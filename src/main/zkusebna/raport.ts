import { Obraz, novyObraz } from './png';
import { prevzorkuj } from './pixely';

/**
 * Dlaždice přesně podle raportu látky.
 *
 * ## Proč
 *
 * Patrik, 8. 12.: PKHVB19 „super sedí velikost vzoru, ale jde vidět, že je
 * poskládaný z opakujících se… nesedí to dokonale", PKT23 buldočci „ten
 * vzor jak se opakuje to úplně rozhazuje". Dlaždice byla výřez z fotky
 * prolnutý s posunutou kopií (bezSvu). Na každém švu se potkaly dvě místa
 * látky, která k sobě nepatří, a vznikla mřížka švů a průsvitných
 * dvojníků, kterou oko hned pozná.
 *
 * Tkaná látka (kravata, motýlek, vesta) má ale přesný **raport** — vzor se
 * opakuje po dvou vektorech (u buldočků „o sloupec vedle" a „o řadu níž
 * a půl sloupce vedle"). Když se ty vektory najdou, dá se z fotky složit
 * dlaždice, která navazuje sama, bez jakéhokoli prolínání, a vypadá jako
 * skutečná látka — ta se taky jen opakuje.
 *
 * ## Jak
 *
 *  1. Autokorelace jasu na zmenšeném výřezu dá vrcholy v místech, kde se
 *     látka překrývá sama se sebou. Dva nejkratší nezávislé vrcholy jsou
 *     mřížka raportu.
 *  2. Vektory se zpřesní na plném rozlišení na co nejvzdálenějším násobku
 *     (chyba se dělí počtem opakování).
 *  3. Dlaždice musí mít strany vodorovně a svisle (vykreslení ji skládá po
 *     řádcích a sloupcích). Najde se nejmenší kombinace vektorů, která je
 *     téměř vodorovná a téměř svislá; zbytek (zlomek stupně) se srovná
 *     nepatrným zkosením, které není vidět.
 *  4. Každý bod dlaždice je medián všech opakování na fotce — šum, záhyby
 *     a odlesky se tím vyruší, motiv zůstane ostrý.
 *  5. Kontrola: z dlaždice se fotka složí zpátky; když se moc liší (vzor
 *     se neopakuje, paisley, velký květ), vrací se null a látka jde
 *     postaru.
 */

export interface Raport {
  obraz: Obraz;
  /** Kolik šířky výřezu ukazuje dlaždice (kvůli centimetrům). */
  podil: number;
  /** Vektory raportu v bodech výřezu (pro testy a ladění). */
  a: [number, number];
  b: [number, number];
  /** Zbytková chyba složení zpátky (0 = přesně, 1 = jako průměr). */
  chyba: number;
  /** Totéž jen na výrazných bodech (motivech). */
  vyrazna: number;
  /** Korelace na vektorech raportu (0–1). */
  sila: number;
}

type V = [number, number];

/** Jas a barevná odchylka (modrá − červená), bez průměru. */
function kanaly(o: Obraz): { j: Float32Array; c: Float32Array } {
  const n = o.sirka * o.vyska;
  const j = new Float32Array(n); const c = new Float32Array(n);
  let sj = 0; let sc = 0;
  for (let i = 0; i < n; i++) {
    const r = o.body[i * 4]; const g = o.body[i * 4 + 1]; const b = o.body[i * 4 + 2];
    j[i] = 0.3 * r + 0.59 * g + 0.11 * b; c[i] = 0.5 * (b - r);
    sj += j[i]; sc += c[i];
  }
  sj /= n; sc /= n;
  for (let i = 0; i < n; i++) { j[i] -= sj; c[i] -= sc; }
  return { j, c };
}

/** Normovaná korelace obrazu se sebou posunutým o (dx, dy). */
function korelace(k: { j: Float32Array; c: Float32Array }, w: number, h: number, dx: number, dy: number, krok = 1): number {
  let s = 0; let a = 0; let b = 0; let n = 0;
  const x0 = Math.max(0, -dx); const x1 = Math.min(w, w - dx);
  const y0 = Math.max(0, -dy); const y1 = Math.min(h, h - dy);
  for (let y = y0; y < y1; y += krok) {
    const r = y * w; const r2 = (y + dy) * w + dx;
    for (let x = x0; x < x1; x += krok) {
      const p = k.j[r + x]; const q = k.j[r2 + x];
      const pc = k.c[r + x]; const qc = k.c[r2 + x];
      s += p * q + pc * qc; a += p * p + pc * pc; b += q * q + qc * qc; n++;
    }
  }
  if (n < 16 || a <= 0 || b <= 0) return -1;
  return s / Math.sqrt(a * b);
}

/** Bilineární vzorek (bez kontroly mezí — volající hlídá). */
function vzorek(o: Obraz, x: number, y: number, out: number[]): void {
  const x0 = Math.floor(x); const y0 = Math.floor(y);
  const tx = x - x0; const ty = y - y0;
  const W = o.sirka;
  const i00 = (y0 * W + x0) * 4; const i10 = i00 + 4; const i01 = i00 + W * 4; const i11 = i01 + 4;
  for (let c = 0; c < 3; c++) {
    out[c] = (o.body[i00 + c] * (1 - tx) + o.body[i10 + c] * tx) * (1 - ty) + (o.body[i01 + c] * (1 - tx) + o.body[i11 + c] * tx) * ty;
  }
}

const delka = (v: V) => Math.hypot(v[0], v[1]);
const krat = (v: V, k: number): V => [v[0] * k, v[1] * k];
const plus = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1]];
const mezi = (a: V, b: V) => Math.abs(a[0] * b[1] - a[1] * b[0]) / Math.max(1e-9, delka(a) * delka(b));

/**
 * Vektory raportu na zmenšeném obraze: dva nejkratší nezávislé vrcholy
 * autokorelace. Vrací je v bodech zmenšeniny, nebo null.
 */
function mrizka(k: { j: Float32Array; c: Float32Array }, w: number, h: number): { a: V; b: V; sila: number } | null {
  const RX = Math.floor(w * 0.7); const RY = Math.floor(h * 0.7);
  const sx = 2 * RX + 1;
  const mapa = new Float32Array(sx * (RY + 1)).fill(NaN);
  const at = (dx: number, dy: number) => {
    if (dy < 0) { dx = -dx; dy = -dy; }
    if (dy > RY || Math.abs(dx) > RX) return NaN;
    return mapa[dy * sx + dx + RX];
  };
  for (let dy = 0; dy <= RY; dy++) {
    for (let dx = -RX; dx <= RX; dx++) {
      if (dy === 0 && dx <= 0) continue;
      /* Překryv aspoň čtvrtina — jinak je korelace náhoda */
      if ((w - Math.abs(dx)) * (h - dy) < w * h * 0.25) continue;
      mapa[dy * sx + dx + RX] = korelace(k, w, h, dx, dy);
    }
  }
  /* Vrcholy: místní maxima mimo středový lalok */
  const vrcholy: { v: V; c: number }[] = [];
  for (let dy = 0; dy <= RY; dy++) {
    for (let dx = -RX; dx <= RX; dx++) {
      if (dy === 0 && dx <= 0) continue;
      const c = at(dx, dy);
      if (!(c >= 0.25) || dx * dx + dy * dy < 6) continue;
      let max = true;
      for (let oy = -1; oy <= 1 && max; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          if (!ox && !oy) continue;
          const nx = dx + ox; const ny = dy + oy;
          if (nx === 0 && ny === 0) { max = false; break; }
          if (at(nx, ny) > c) { max = false; break; }
        }
      }
      if (max) vrcholy.push({ v: [dx, dy], c });
    }
  }
  if (vrcholy.length < 2) return null;
  const nej = Math.max(...vrcholy.map((p) => p.c));
  const prah = Math.max(0.3, nej * 0.6);
  const silne = vrcholy.filter((p) => p.c >= prah).sort((p, q) => delka(p.v) - delka(q.v));
  if (silne.length < 2) return null;
  const a = silne[0];
  const b = silne.find((p) => mezi(p.v, a.v) > 0.42);
  if (!b) return null;
  /* Mřížka musí sedět i na součtu a rozdílu (jinak to byly dva náhodné vrcholy) */
  const blizko = (v: V) => {
    const x = Math.round(v[0]); const y = Math.round(v[1]);
    let m = NaN;
    for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
      const c = at(x + ox, y + oy);
      if (!Number.isNaN(c)) m = Number.isNaN(m) ? c : Math.max(m, c);
    }
    return m;
  };
  /* Součet i rozdíl mimo změřený rozsah (výřez jen na dvě opakování) — nedá se ověřit, nechá se být */
  const overeni = [blizko(plus(a.v, b.v)), blizko(plus(a.v, krat(b.v, -1)))].filter((c) => !Number.isNaN(c));
  if (overeni.length && Math.max(...overeni) < prah * 0.75) return null;
  return { a: a.v, b: b.v, sila: Math.min(a.c, b.c) };
}

/** Zpřesnění vektoru na větším obraze: vrchol korelace u co nejvzdálenějšího násobku. */
function zpresni(k: { j: Float32Array; c: Float32Array }, w: number, h: number, v: V): V {
  let n = 1;
  while (Math.abs(v[0] * (n + 1)) <= w * 0.6 && Math.abs(v[1] * (n + 1)) <= h * 0.6) n++;
  const cil = krat(v, n);
  const R = 2 + Math.ceil(n * 0.04 * delka(v));
  const krok = w * h > 60000 ? 2 : 1;
  let nej = -2; let bx = Math.round(cil[0]); let by = Math.round(cil[1]);
  const pole = new Map<string, number>();
  const kor = (x: number, y: number) => {
    const key = `${x},${y}`;
    let c = pole.get(key);
    if (c === undefined) { c = korelace(k, w, h, x, y, krok); pole.set(key, c); }
    return c;
  };
  for (let y = Math.round(cil[1]) - R; y <= Math.round(cil[1]) + R; y++) {
    for (let x = Math.round(cil[0]) - R; x <= Math.round(cil[0]) + R; x++) {
      const c = kor(x, y);
      if (c > nej) { nej = c; bx = x; by = y; }
    }
  }
  /* Podbodové doladění parabolou v obou osách */
  const para = (l: number, s: number, r: number) => { const d = l - 2 * s + r; return d < 0 ? Math.max(-0.5, Math.min(0.5, 0.5 * (l - r) / d)) : 0; };
  const fx = para(kor(bx - 1, by), nej, kor(bx + 1, by));
  const fy = para(kor(bx, by - 1), nej, kor(bx, by + 1));
  return [(bx + fx) / n, (by + fy) / n];
}

/**
 * Dlaždice podle raportu, nebo null (vzor se neopakuje, je jednobarevný,
 * nebo je ve výřezu málo opakování).
 */
export function dlazdiceZRaportu(o: Obraz, max = 200): Raport | null {
  const W = o.sirka; const H = o.vyska;
  /* Z menšího výřezu se mřížka splete (vazba látky, záhyby) */
  if (W < 96 || H < 96) return null;
  /* 1. hrubě na zmenšenině (rychlost) */
  const s1 = Math.min(1, Math.sqrt(9000 / (W * H)));
  const w1 = Math.max(12, Math.round(W * s1)); const h1 = Math.max(12, Math.round(H * s1));
  const m1 = s1 < 1 ? prevzorkuj(o, w1, h1) : o;
  const k1 = kanaly(m1);
  let rozptyl = 0;
  for (let i = 0; i < w1 * h1; i++) rozptyl += k1.j[i] * k1.j[i] + k1.c[i] * k1.c[i];
  if (Math.sqrt(rozptyl / (w1 * h1)) < 5) return null;
  let hrube = mrizka(k1, w1, h1);
  let sx1 = W / w1; let sy1 = H / h1;
  /* Drobný vzor (puntíky) se na zmenšenině slije — zkusit jemněji */
  if (!hrube || delka(hrube.a) < 4) {
    const s2 = Math.min(1, Math.sqrt(30000 / (W * H)));
    if (s2 > s1 * 1.2) {
      const w2 = Math.round(W * s2); const h2 = Math.round(H * s2);
      const m2 = s2 < 1 ? prevzorkuj(o, w2, h2) : o;
      /* Jen krátké posuny — drobný vzor má krátký raport */
      const k2 = kanaly(m2);
      const vyrez = Math.min(w2, h2, 90);
      const kk = { j: new Float32Array(vyrez * vyrez), c: new Float32Array(vyrez * vyrez) };
      const ox = Math.floor((w2 - vyrez) / 2); const oy = Math.floor((h2 - vyrez) / 2);
      for (let y = 0; y < vyrez; y++) for (let x = 0; x < vyrez; x++) {
        kk.j[y * vyrez + x] = k2.j[(y + oy) * w2 + x + ox]; kk.c[y * vyrez + x] = k2.c[(y + oy) * w2 + x + ox];
      }
      const jemne = mrizka(kk, vyrez, vyrez);
      /* Ve středovém čtverci se musí vejít aspoň tři opakování — jinak je to náhoda */
      if (jemne && Math.max(delka(jemne.a), delka(jemne.b)) <= vyrez * 0.34) { hrube = jemne; sx1 = W / w2; sy1 = H / h2; }
    }
  }
  if (!hrube) return null;
  /* 2. zpřesnit na větším obraze */
  const s3 = Math.min(1, Math.sqrt(160000 / (W * H)));
  const w3 = Math.round(W * s3); const h3 = Math.round(H * s3);
  const m3 = s3 < 1 ? prevzorkuj(o, w3, h3) : o;
  const k3 = kanaly(m3);
  const naM3 = (v: V): V => [v[0] * sx1 * w3 / W, v[1] * sy1 * h3 / H];
  const a3 = zpresni(k3, w3, h3, naM3(hrube.a));
  const b3 = zpresni(k3, w3, h3, naM3(hrube.b));
  let a: V = [a3[0] * W / w3, a3[1] * H / h3];
  let b: V = [b3[0] * W / w3, b3[1] * H / h3];
  if (mezi(a, b) < 0.3) return null;
  /* Redukce mřížky (Gauss) — co nejkratší a nejkolmější */
  for (let i = 0; i < 8; i++) {
    if (delka(b) < delka(a)) [a, b] = [b, a];
    const t = Math.round((a[0] * b[0] + a[1] * b[1]) / (a[0] * a[0] + a[1] * a[1]));
    if (!t) break;
    b = [b[0] - t * a[0], b[1] - t * a[1]];
  }
  /* Výřez musí ukázat aspoň dvě opakování v každém směru */
  const det = a[0] * b[1] - a[1] * b[0];
  if (Math.abs(det) < 9) return null;
  if ((W * H) / Math.abs(det) < 3.5) return null;

  /* 3. vodorovná a svislá kombinace */
  const LIM = Math.max(W, H) * 1.6;
  let nejlepsi: { h: V; v: V; skore: number } | null = null;
  const kandidati: V[] = [];
  for (let i = -14; i <= 14; i++) {
    for (let j = -14; j <= 14; j++) {
      if (!i && !j) continue;
      const v: V = [i * a[0] + j * b[0], i * a[1] + j * b[1]];
      if (delka(v) <= LIM) kandidati.push(v);
    }
  }
  const vodorovne = kandidati.filter((v) => v[0] > 0 && Math.abs(v[1]) / delka(v) < 0.16);
  const svisle = kandidati.filter((v) => v[1] > 0 && Math.abs(v[0]) / delka(v) < 0.16);
  for (const hv of vodorovne) {
    for (const vv of svisle) {
      const Lx = Math.round(delka(hv)); const Ly = Math.round(delka(vv));
      if (Lx < 6 || Ly < 6) continue;
      /* Zkreslení: matice, která pošle hv → (Lx, 0) a vv → (0, Ly) */
      const d = hv[0] * vv[1] - hv[1] * vv[0];
      if (Math.abs(d) < 1) continue;
      const M = [Lx * vv[1] / d, -Lx * vv[0] / d, -Ly * hv[1] / d, Ly * hv[0] / d];
      const zkresleni = Math.hypot(M[0] - 1, M[1], M[2], M[3] - 1);
      if (zkresleni > 0.17) continue;
      const skore = Lx * Ly * (1 + zkresleni * 6);
      if (!nejlepsi || skore < nejlepsi.skore) nejlepsi = { h: hv, v: vv, skore };
    }
  }
  if (!nejlepsi) return null;
  const Lx = Math.round(delka(nejlepsi.h)); const Ly = Math.round(delka(nejlepsi.v));
  if (Lx * Ly > 900 * 900) return null;
  const hv = nejlepsi.h; const vv = nejlepsi.v;
  /* Dlaždice → výřez: t = (x/Lx)·hv + (y/Ly)·vv */
  const naVyrez = (x: number, y: number): V => [x / Lx * hv[0] + y / Ly * vv[0], x / Lx * hv[1] + y / Ly * vv[1]];
  const inv = [b[1] / det, -b[0] / det, -a[1] / det, a[0] / det];

  /* 4. medián všech opakování */
  const k = Math.min(1, max / Math.max(Lx, Ly));
  const ow = Math.max(4, Math.round(Lx * k)); const oh = Math.max(4, Math.round(Ly * k));
  const out = novyObraz(ow, oh);
  /* Posuny mřížky, které padnou do výřezu (rozprostřené, nejvýš 41) */
  const posuny: V[] = [];
  const N = Math.ceil(Math.max(W, H) / Math.min(delka(a), delka(b))) + 2;
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) posuny.push([i * a[0] + j * b[0], i * a[1] + j * b[1]]);
  const stred: V = [W / 2, H / 2];
  /* Buňka kolem středu výřezu a její obdélník */
  const rohy: V[] = [[0, 0], a, b, plus(a, b)];
  const bx0 = Math.floor(stred[0] + Math.min(...rohy.map((r) => r[0]))); const bx1 = Math.ceil(stred[0] + Math.max(...rohy.map((r) => r[0])));
  const by0 = Math.floor(stred[1] + Math.min(...rohy.map((r) => r[1]))); const by1 = Math.ceil(stred[1] + Math.max(...rohy.map((r) => r[1])));
  /* Opakování, jejichž buňka leží (skoro celá) ve výřezu — nejbližší ke středu (fotka se k okrajům listu kroutí) */
  /* Opakování nejblíž ke středu (fotka se k okrajům listu kroutí); buňka aspoň zčásti ve výřezu */
  const stredBunky = plus(stred, krat(plus(a, b), 0.5));
  const bunka = posuny
    .filter((p) => { const c = plus(stredBunky, p); return c[0] > -delka(a) * 0.3 && c[1] > -delka(b) * 0.3 && c[0] < W + delka(a) * 0.3 && c[1] < H + delka(b) * 0.3; })
    .sort((p, q) => delka(p) - delka(q))
    .slice(0, 36);
  /*
   * Každé opakování se ještě dorovná o pár bodů: fotka kravaty není
   * dokonale rovná (perspektiva, mírné zvlnění), takže mřížka na okrajích
   * ujede. Bez dorovnání by průměr motiv rozmazal.
   */
  const jas = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) jas[i] = 0.3 * o.body[i * 4] + 0.59 * o.body[i * 4 + 1] + 0.11 * o.body[i * 4 + 2];
  const krokK = (bx1 - bx0) * (by1 - by0) > 6000 ? 2 : 1;
  const shoda = (dx: number, dy: number) => {
    let s = 0; let aa = 0; let bb = 0; let sa = 0; let sb = 0; let n = 0;
    for (let y = Math.max(by0, 0, -dy); y < Math.min(by1, H, H - dy); y += krokK) {
      for (let x = Math.max(bx0, 0, -dx); x < Math.min(bx1, W, W - dx); x += krokK) {
        const p = jas[y * W + x]; const q = jas[(y + dy) * W + x + dx];
        s += p * q; aa += p * p; bb += q * q; sa += p; sb += q; n++;
      }
    }
    if (n < 16) return -1;
    const cov = s - sa * sb / n; const va = aa - sa * sa / n; const vb = bb - sb * sb / n;
    return va > 0 && vb > 0 ? cov / Math.sqrt(va * vb) : -1;
  };
  const vybrane: { p: V; c: number }[] = bunka.map((p) => {
    if (!p[0] && !p[1]) return { p, c: 1 };
    const Rr = Math.min(10, 2 + Math.round(delka(p) * 0.03));
    let nej = -2; let best: V = p;
    const px0 = Math.round(p[0]); const py0 = Math.round(p[1]);
    for (let dy = -Rr; dy <= Rr; dy++) {
      for (let dx = -Rr; dx <= Rr; dx++) {
        const c = shoda(px0 + dx, py0 + dy);
        if (c > nej) { nej = c; best = [px0 + dx, py0 + dy]; }
      }
    }
    return nej > 0.2 ? { p: best, c: nej } : { p, c: 0.05 };
  });
  /* Váha bodu: plynule k nule u okraje výřezu (žádné švy, kde opakování končí) a víc u středu */
  const nabeh = Math.max(4, Math.min(W, H) * 0.08);
  const sigma2 = 2 * (0.4 * Math.max(W, H)) ** 2;
  const vaha = (q: V) => {
    const d = Math.min(q[0] - 1, q[1] - 1, W - 2 - q[0], H - 2 - q[1]);
    if (d <= 0) return 0;
    const r = Math.min(1, d / nabeh);
    return r * r * (3 - 2 * r) * Math.exp(-((q[0] - stred[0]) ** 2 + (q[1] - stred[1]) ** 2) / sigma2);
  };
  const px: number[] = [0, 0, 0];
  const vz: number[] = []; const vh: number[] = [];
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const t = naVyrez((x + 0.5) / k, (y + 0.5) / k);
      /* Do základní buňky kolem středu výřezu */
      const u = inv[0] * t[0] + inv[1] * t[1]; const v = inv[2] * t[0] + inv[3] * t[1];
      const fu = u - Math.floor(u); const fv = v - Math.floor(v);
      const zaklad: V = [stred[0] + fu * a[0] + fv * b[0], stred[1] + fu * a[1] + fv * b[1]];
      vz.length = 0; vh.length = 0;
      for (const { p, c } of vybrane) {
        const q = plus(zaklad, p);
        const w = vaha(q) * c * c;
        if (w <= 1e-6) continue;
        vzorek(o, q[0], q[1], px);
        vz.push(px[0], px[1], px[2]); vh.push(w);
      }
      const i = (y * ow + x) * 4;
      if (!vh.length) {
        vzorek(o, Math.min(W - 2, Math.max(0, zaklad[0])), Math.min(H - 2, Math.max(0, zaklad[1])), px);
        out.body[i] = Math.round(px[0]); out.body[i + 1] = Math.round(px[1]); out.body[i + 2] = Math.round(px[2]); out.body[i + 3] = 255;
        continue;
      }
      /* Vážený průměr a jedno kolo potlačení odlehlých (odlesk, záhyb na jednom opakování) */
      let m0 = 0; let m1 = 0; let m2 = 0; let sw = 0;
      for (let n = 0; n < vh.length; n++) { m0 += vz[n * 3] * vh[n]; m1 += vz[n * 3 + 1] * vh[n]; m2 += vz[n * 3 + 2] * vh[n]; sw += vh[n]; }
      m0 /= sw; m1 /= sw; m2 /= sw;
      if (vh.length > 2) {
        let r0 = 0; let r1 = 0; let r2 = 0; let sw2 = 0;
        for (let n = 0; n < vh.length; n++) {
          const d = Math.abs(vz[n * 3] - m0) + Math.abs(vz[n * 3 + 1] - m1) + Math.abs(vz[n * 3 + 2] - m2);
          const w = vh[n] / (1 + (d / 45) ** 2);
          r0 += vz[n * 3] * w; r1 += vz[n * 3 + 1] * w; r2 += vz[n * 3 + 2] * w; sw2 += w;
        }
        m0 = r0 / sw2; m1 = r1 / sw2; m2 = r2 / sw2;
      }
      out.body[i] = Math.round(m0); out.body[i + 1] = Math.round(m1); out.body[i + 2] = Math.round(m2); out.body[i + 3] = 255;
    }
  }

  /*
   * 5. kontrola: složit výřez zpátky (zmenšeně, rozmazaně — vazba látky
   * a zlomky bodu nevadí) a porovnat. Dvě čísla: celková chyba a chyba
   * na výrazných bodech (motivech). Ta druhá pozná, když se mřížka chytila
   * jen keprové vazby a řídké motivy (planetky, PKT28) ztratila.
   */
  const cw = Math.min(W, 120); const cs = cw / W; const ch = Math.max(8, Math.round(H * cs));
  const orig = prevzorkuj(o, cw, ch);
  const zpet = new Float32Array(cw * ch * 3);
  const dd = hv[0] * vv[1] - hv[1] * vv[0];
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const rx = (x + ox) / cs - stred[0]; const ry = (y + oy) / cs - stred[1];
        const tx = (rx * vv[1] - ry * vv[0]) / dd * Lx; const ty = (hv[0] * ry - hv[1] * rx) / dd * Ly;
        const ux = ((tx * k) % ow + ow) % ow; const uy = ((ty * k) % oh + oh) % oh;
        const j = (Math.min(oh - 1, Math.floor(uy)) * ow + Math.min(ow - 1, Math.floor(ux))) * 4;
        for (let c = 0; c < 3; c++) zpet[(y * cw + x) * 3 + c] += out.body[j + c] / 4;
      }
    }
  }
  const rozmaz = (z: (i: number) => number) => {
    const r = new Float32Array(cw * ch * 3);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) for (let c = 0; c < 3; c++) {
      let sum = 0; let nn = 0;
      for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
        const xx = x + ox; const yy = y + oy;
        if (xx < 0 || yy < 0 || xx >= cw || yy >= ch) continue;
        sum += z((yy * cw + xx) * 3 + c); nn++;
      }
      r[(y * cw + x) * 3 + c] = sum / nn;
    }
    return r;
  };
  const P = rozmaz((i) => orig.body[Math.floor(i / 3) * 4 + i % 3]);
  const Z = rozmaz((i) => zpet[i]);
  const prumer = [0, 0, 0];
  const N3 = cw * ch;
  for (let i = 0; i < N3 * 3; i++) prumer[i % 3] += P[i] / N3;
  const odch = new Float32Array(N3); const roz = new Float32Array(N3);
  let rozdil = 0; let odchylka = 0;
  for (let i = 0; i < N3; i++) {
    for (let c = 0; c < 3; c++) { odch[i] += Math.abs(P[i * 3 + c] - prumer[c]); roz[i] += Math.abs(P[i * 3 + c] - Z[i * 3 + c]); }
    rozdil += roz[i]; odchylka += odch[i];
  }
  const chyba = rozdil / Math.max(1, odchylka);
  const prahV = (odchylka / N3) * 2;
  let rv = 0; let ov = 0;
  for (let i = 0; i < N3; i++) if (odch[i] > prahV) { rv += roz[i]; ov += odch[i]; }
  const vyrazna = ov > 0 ? rv / ov : chyba;
  /* Prahy z 380 fotek kravat, motýlků a vest (raport-test): dobré dlaždice do 0,85 / 0,78 */
  if (chyba > 0.85 || vyrazna > 0.78) return null;
  return { obraz: naStred(out), podil: Lx / W, a, b, chyba, vyrazna, sila: hrube.sila };
}

/**
 * Posune dlaždici dokola tak, aby nejvýraznější sloupec (motivy) byl
 * uprostřed. Vykreslení dlaždici středí na kus — řada motivů pak jde
 * středem kravaty jako na skutečné, ne useknutá u kraje.
 */
export function naStred(o: Obraz): Obraz {
  const { sirka: w, vyska: h } = o;
  const prumer = [0, 0, 0];
  for (let i = 0; i < w * h; i++) for (let c = 0; c < 3; c++) prumer[c] += o.body[i * 4 + c] / (w * h);
  const sloupce = new Float64Array(w);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    sloupce[x] += Math.abs(o.body[i] - prumer[0]) + Math.abs(o.body[i + 1] - prumer[1]) + Math.abs(o.body[i + 2] - prumer[2]);
  }
  const r = Math.max(1, Math.round(w / 8));
  let nej = -1; let kde = 0;
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let d = -r; d <= r; d++) sum += sloupce[((x + d) % w + w) % w];
    if (sum > nej) { nej = sum; kde = x; }
  }
  const posun = Math.round(w / 2 - kde);
  if (!posun) return o;
  const out = novyObraz(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const j = (y * w + ((x - posun) % w + w) % w) * 4; const i = (y * w + x) * 4;
    for (let c = 0; c < 4; c++) out.body[i + c] = o.body[j + c];
  }
  return out;
}
