/**
 * Regata z fotky výrobku — bez AI, přesně jak vypadá.
 *
 * Patrik (20. 12.): „podívej se na to ještě pořádněji, aby to sedělo
 * přesně… regata má většinou i druhou fotku, kde jde vidět celá".
 *
 * Šablona regaty v kabině je obecný tvar se záhyby a látka se do ní jen
 * vydláždí — vzor, lesk i tvar uzlu tak sedí jen přibližně. Regata ale
 * skoro vždy má fotku, kde je vidět celá: samotná na bílém pozadí, nebo
 * na černé figuríně před šedou stěnou. Z té se vyřízne celá (uzel i list),
 * pásek kolem krku se odřízne a regata se posadí na model podle šířky
 * uzlu šablony. Vzor, barva a světlo jsou pak ty skutečné.
 *
 * Fotka sady na košili pod vestou se nepoužije — regata tam splývá
 * s košilí a je z půlky zakrytá. Pozná se podle tvaru: regata je úzký
 * dlouhý pruh se špičkou dole, nic jiného.
 */
import { Obraz, novyObraz } from './png';
import * as px from './pixely';

export interface RegataNalez {
  /** Maska regaty v rozměru fotky (255 = regata), bez pásku */
  maska: Uint8Array;
  ram: { x: number; y: number; w: number; h: number };
  /** Šířka uzlu (medián v horní části) a jeho střed */
  uzelSirka: number;
  uzelStred: number;
  /** Krček pod uzlem — o kolik bodů pod horním okrajem rámu */
  krcek?: number;
  skore: number;
  /** Proč fotka neprošla (pro ladění) */
  duvod?: string;
}

const jas = (b: Uint8Array, i: number) => b[i * 4] * 0.3 + b[i * 4 + 1] * 0.59 + b[i * 4 + 2] * 0.11;
const sytost = (b: Uint8Array, i: number) =>
  Math.max(b[i * 4], b[i * 4 + 1], b[i * 4 + 2]) - Math.min(b[i * 4], b[i * 4 + 1], b[i * 4 + 2]);

/** Převažující barva okraje fotky a jak moc převažuje */
function barvaKraje(f: Obraz): { rgb: [number, number, number]; podil: number } {
  const { sirka: w, vyska: h, body } = f;
  const kose = new Map<number, number[]>();
  let n = 0;
  const pridej = (i: number) => {
    const k = ((body[i * 4] >> 4) << 8) | ((body[i * 4 + 1] >> 4) << 4) | (body[i * 4 + 2] >> 4);
    const s = kose.get(k) ?? [0, 0, 0, 0];
    s[0] += body[i * 4]; s[1] += body[i * 4 + 1]; s[2] += body[i * 4 + 2]; s[3] += 1;
    kose.set(k, s); n += 1;
  };
  for (let x = 0; x < w; x += 2) { pridej(x); pridej((h - 1) * w + x); }
  for (let y = 0; y < h; y += 2) { pridej(y * w); pridej(y * w + w - 1); }
  let nej: number[] = [0, 0, 0, 0];
  for (const s of kose.values()) if (s[3] > nej[3]) nej = s;
  return { rgb: [nej[0] / nej[3], nej[1] / nej[3], nej[2] / nej[3]], podil: nej[3] / Math.max(1, n) };
}

/**
 * Najde na fotce celou regatu (uzel a list), bez pásku kolem krku.
 * Vrací null, když na fotce samostatná celá regata není.
 */
export function najdiRegatu(f: Obraz, ladit?: (z: Record<string, unknown>) => void): RegataNalez | null {
  const { sirka: w, vyska: h, body } = f;
  if (w < 150 || h < 200) return null;
  const kraj = barvaKraje(f);
  const svetlePozadi = kraj.rgb[0] * 0.3 + kraj.rgb[1] * 0.59 + kraj.rgb[2] * 0.11 > 200 && kraj.podil > 0.35;
  /* Pozadí od kraje; na bílém se nesmí „rozlít" do bílé regaty */
  const pozadi = px.pozadiOdKraje(f, 16, svetlePozadi ? 26 : 0);
  /* Černá figurína: tmavé a bez barvy */
  const kandidat = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (pozadi[i]) continue;
    if (!svetlePozadi && jas(body, i) < 58 && sytost(body, i) < 28) continue;
    kandidat[i] = 1;
  }
  /* Souvislá oblast, která prochází středem fotky (regata visí uprostřed) */
  const oznac = new Int32Array(w * h).fill(-1);
  let nejId = -1; let nejVel = 0;
  const fronta = new Int32Array(w * h);
  let id = 0;
  for (let y = Math.round(h * 0.35); y < h * 0.7; y += 3) {
    for (let x = Math.round(w * 0.38); x < w * 0.62; x += 3) {
      const s = y * w + x;
      if (!kandidat[s] || oznac[s] >= 0) continue;
      let hl = 0; let ko = 0; let vel = 0;
      fronta[ko++] = s; oznac[s] = id;
      while (hl < ko) {
        const i = fronta[hl++]; vel += 1;
        const cx = i % w; const cy = (i - cx) / w;
        if (cx > 0 && kandidat[i - 1] && oznac[i - 1] < 0) { oznac[i - 1] = id; fronta[ko++] = i - 1; }
        if (cx < w - 1 && kandidat[i + 1] && oznac[i + 1] < 0) { oznac[i + 1] = id; fronta[ko++] = i + 1; }
        if (cy > 0 && kandidat[i - w] && oznac[i - w] < 0) { oznac[i - w] = id; fronta[ko++] = i - w; }
        if (cy < h - 1 && kandidat[i + w] && oznac[i + w] < 0) { oznac[i + w] = id; fronta[ko++] = i + w; }
      }
      if (vel > nejVel) { nejVel = vel; nejId = id; }
      id += 1;
    }
  }
  if (nejId < 0 || nejVel < w * h * 0.01) return null;
  /* Řádky: interval kolem středu regaty (tmavé ornamenty uvnitř se zaplní) */
  const levy = new Int32Array(h).fill(-1); const pravy = new Int32Array(h).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (oznac[y * w + x] !== nejId) continue;
      if (levy[y] < 0) levy[y] = x;
      pravy[y] = x;
    }
  }
  const radky: number[] = [];
  for (let y = 0; y < h; y++) if (levy[y] >= 0) radky.push(y);
  if (radky.length < h * 0.25) return { maska: new Uint8Array(0), ram: { x: 0, y: 0, w: 0, h: 0 }, uzelSirka: 0, uzelStred: 0, skore: 0, duvod: 'krátká' } as RegataNalez;
  const y0 = radky[0]; const y1 = radky[radky.length - 1];
  const vyskaR = y1 - y0 + 1;
  const sirkaR = (y: number) => (levy[y] < 0 ? 0 : pravy[y] - levy[y] + 1);
  const median = (a: number[]) => { const s = [...a].sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
  const percentil = (a: number[], q: number) => { const s = [...a].sort((p, r) => p - r); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0; };
  /* Mezera uvnitř řádku — pásek kolem krku figuríny má dvě části */
  const sMezerou = (y: number) => {
    if (levy[y] < 0) return false;
    let dira = 0; let nej = 0;
    for (let x = levy[y]; x <= pravy[y]; x++) {
      if (oznac[y * w + x] === nejId) { nej = Math.max(nej, dira); dira = 0; } else dira += 1;
    }
    return nej > (pravy[y] - levy[y] + 1) * 0.12;
  };
  const vyhlazena = (y: number) => {
    const o: number[] = [];
    for (let k = -3; k <= 3; k++) if (y + k >= y0 && y + k <= y1) o.push(sirkaR(y + k));
    return median(o);
  };
  /*
   * Tvar regaty: uzel nahoře, pod ním zúžení („krček") a pak list.
   * Krček je nejužší místo v horní polovině.
   */
  let krcek = -1; let krcekS = Infinity;
  for (let y = Math.round(y0 + vyskaR * 0.08); y <= y0 + vyskaR * 0.5; y++) {
    const v = vyhlazena(y);
    if (v > 0 && v < krcekS) { krcekS = v; krcek = y; }
  }
  const zamitniR = (duvod: string, ram = { x: 0, y: y0, w: 0, h: vyskaR }): RegataNalez =>
    ({ maska: new Uint8Array(0), ram, uzelSirka: 0, uzelStred: 0, skore: 0, duvod });
  if (krcek < 0) return zamitniR('bez krčku');
  /*
   * Uzel: od krčku nahoru, dokud se šířka nezmění skokem (pásek kolem
   * krku je najednou mnohem širší nebo má mezeru) nebo se nezúží na
   * pásek nad uzlem.
   */
  let zacatek = krcek; let maxUzel = sirkaR(krcek);
  for (let y = krcek - 1; y >= y0; y--) {
    const sw = sirkaR(y);
    if (!sw || sMezerou(y)) break;
    if (sw > maxUzel * 1.2 + 4 && krcek - y > 3) break;
    if (maxUzel > krcekS * 1.4 && sw < maxUzel * 0.3) break;
    maxUzel = Math.max(maxUzel, sw);
    zacatek = y;
  }
  const radkyUzlu: number[] = []; const stredyUzlu: number[] = [];
  for (let y = zacatek; y < krcek; y++) if (sirkaR(y)) { radkyUzlu.push(sirkaR(y)); stredyUzlu.push((levy[y] + pravy[y]) / 2); }
  const uzel = percentil(radkyUzlu, 0.85);
  const vyska2 = y1 - zacatek + 1;
  if (ladit) {
    const prof: string[] = [];
    for (let y = y0; y <= y1; y += Math.max(1, Math.round(vyskaR / 40))) prof.push(`${y}:${sirkaR(y)}${sMezerou(y) ? '|' : ''}`);
    ladit({ y0, y1, h, krcek, krcekS, uzel, zacatek, prof: prof.join(' ') });
  }
  let maxS = 0; let list = 0; let xl = w; let xr = 0;
  for (let y = zacatek; y <= y1; y++) {
    maxS = Math.max(maxS, sirkaR(y));
    if (y > krcek) list = Math.max(list, sirkaR(y));
    if (levy[y] >= 0) { xl = Math.min(xl, levy[y]); xr = Math.max(xr, pravy[y]); }
  }
  const ram = { x: xl, y: zacatek, w: xr - xl + 1, h: vyska2 };
  const zamitni = (duvod: string): RegataNalez => zamitniR(duvod, ram);
  /* Tvar regaty: dlouhá, úzká, uprostřed, se špičkou dole, nikde se nedotýká boků fotky */
  if (krcek - zacatek < vyska2 * 0.05) return zamitni('bez uzlu');
  if (krcekS > uzel * 0.75 || krcekS > list * 0.7) return zamitni(`krček ${krcekS}/${uzel}/${list}`);
  if (vyska2 / maxS < 2.4) return zamitni(`poměr ${(vyska2 / maxS).toFixed(2)}`);
  if (xl <= 2 || xr >= w - 3) return zamitni('na kraji');
  /* Špička smí být u dolního kraje fotky (fotky bývají oříznuté těsně), ale musí být úzká */
  if (y1 >= h - 2 && sirkaR(y1) > maxS * 0.35) return zamitni('uříznutá dole');
  const stred = (xl + xr) / 2;
  if (stred < w * 0.3 || stred > w * 0.7) return zamitni('mimo střed');
  const spicka = median((() => { const o: number[] = []; for (let y = Math.round(y1 - vyska2 * 0.04); y <= y1; y++) if (sirkaR(y)) o.push(sirkaR(y)); return o; })());
  if (spicka > maxS * 0.55) return zamitni('bez špičky');
  /* Hladké boky listu — košile nebo vesta okolo by dělaly skoky */
  let skoku = 0;
  for (let y = krcek + 1; y <= y1; y++) if (Math.abs(sirkaR(y) - sirkaR(y - 1)) > maxS * 0.12) skoku += 1;
  if (skoku > vyska2 * 0.03) return zamitni(`skoky ${skoku}`);
  /*
   * Kolem regaty musí být pozadí nebo figurína — ne košile ani vesta.
   * Na fotce sady pod vestou je regata z půlky zakrytá a splývá s košilí.
   */
  const okoli = (i: number) => !!pozadi[i] || (!svetlePozadi && jas(body, i) < 70 && sytost(body, i) < 40);
  let radku = 0; let cistych = 0;
  const odstup = Math.max(3, Math.round(maxS * 0.04));
  for (let y = zacatek; y <= y1; y += 2) {
    if (levy[y] < 0) continue;
    const xl2 = levy[y] - odstup; const xr2 = pravy[y] + odstup;
    if (xl2 < 0 || xr2 >= w) continue;
    radku += 1;
    if (okoli(y * w + xl2) && okoli(y * w + xr2)) cistych += 1;
  }
  if (!radku || cistych / radku < 0.85) return zamitni(`okolí ${Math.round((cistych / Math.max(1, radku)) * 100)} %`);
  const maska = new Uint8Array(w * h);
  for (let y = zacatek; y <= y1; y++) for (let x = levy[y]; x <= pravy[y]; x++) maska[y * w + x] = 255;
  const uzelStred = median(stredyUzlu);
  return { maska, ram, uzelSirka: uzel, uzelStred, krcek: krcek - zacatek, skore: vyska2 / h + (1 - skoku / vyska2) };
}

/**
 * Regata z fotek posazená do tvaru šablony: uzel na místo uzlu šablony,
 * šířka uzlu podle šablony, list dolů jak je na fotce.
 */
export function regataZFotky(fotky: Obraz[], tvar: Obraz): Obraz | null {
  const { sirka: W, vyska: H } = tvar;
  const ms = new Uint8Array(W * H);
  for (let i = 0; i < ms.length; i++) ms[i] = tvar.body[i * 4 + 3] > 128 ? 255 : 0;
  const t = px.okraje(ms, W, H);
  if (!t.w || !t.h) return null;
  /* Uzel šablony: nad krčkem (nejužší místo v horní polovině), šířka jako u fotky (85. percentil) */
  const lT: number[] = []; const pT: number[] = [];
  for (let y = 0; y < H; y++) {
    let a = -1; let b = -1;
    if (y >= t.y && y < t.y + t.h) for (let x = t.x; x < t.x + t.w; x++) if (ms[y * W + x]) { if (a < 0) a = x; b = x; }
    lT.push(a); pT.push(b);
  }
  const sT = (y: number) => (lT[y] < 0 ? 0 : pT[y] - lT[y] + 1);
  let krcekT = -1; let krcekTS = Infinity;
  for (let y = Math.round(t.y + t.h * 0.08); y <= t.y + t.h * 0.5; y++) {
    const o: number[] = [];
    for (let k = -2; k <= 2; k++) o.push(sT(y + k));
    o.sort((p, q) => p - q);
    if (o[2] > 0 && o[2] < krcekTS) { krcekTS = o[2]; krcekT = y; }
  }
  if (krcekT < 0) return null;
  const sirkyT: number[] = []; const strT: number[] = [];
  for (let y = t.y; y < krcekT; y++) if (sT(y)) { sirkyT.push(sT(y)); strT.push((lT[y] + pT[y]) / 2); }
  if (!sirkyT.length) return null;
  sirkyT.sort((a, b) => a - b); strT.sort((a, b) => a - b);
  const uzelT = sirkyT[Math.min(sirkyT.length - 1, Math.floor(sirkyT.length * 0.85))]; const stredT = strT[strT.length >> 1];
  const vyskaUzluT = krcekT - t.y;

  let nej: { f: Obraz; n: RegataNalez } | null = null;
  for (const f of fotky) {
    const n = najdiRegatu(f);
    if (!n || n.duvod || !n.maska.length) continue;
    if (!nej || n.skore > nej.n.skore) nej = { f, n };
  }
  if (!nej) return null;
  const { f, n } = nej;
  const { x: rx, y: ry, w: rw, h: rh } = n.ram;
  /* Okraj o bod dovnitř — směs látky s pozadím dělá světlou nebo tmavou linku */
  const zuzena = px.zuz(n.maska, f.sirka, f.vyska, Math.max(1, Math.round(rw / 220)));
  let kus = novyObraz(rw, rh);
  for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
    const zi = ((ry + y) * f.sirka + rx + x) * 4; const ci = (y * rw + x) * 4;
    kus.body[ci] = f.body[zi]; kus.body[ci + 1] = f.body[zi + 1]; kus.body[ci + 2] = f.body[zi + 2];
    kus.body[ci + 3] = zuzena[(ry + y) * f.sirka + rx + x];
  }
  /* Pod průhledný okraj barva látky — po zmenšení se okraj nezbarví pozadím */
  let platna = new Uint8Array(rw * rh);
  for (let i = 0; i < platna.length; i++) platna[i] = kus.body[i * 4 + 3] > 0 ? 1 : 0;
  for (let kolo = 0; kolo < 3; kolo++) {
    const dalsi = Uint8Array.from(platna);
    for (let y = 0; y < rh; y++) for (let x = 0; x < rw; x++) {
      const p = y * rw + x;
      if (platna[p]) continue;
      let c = 0; let r = 0; let g = 0; let b = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx; const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= rw || yy >= rh || !platna[yy * rw + xx]) continue;
        const j = (yy * rw + xx) * 4;
        c += 1; r += kus.body[j]; g += kus.body[j + 1]; b += kus.body[j + 2];
      }
      if (c) { kus.body[p * 4] = r / c; kus.body[p * 4 + 1] = g / c; kus.body[p * 4 + 2] = b / c; dalsi[p] = 1; }
    }
    platna = dalsi;
  }
  kus = px.vyhladObrys(kus, 1.2);
  /*
   * Měřítko podle uzlu: šířka i výška uzlu jako u šablony (průměr obou —
   * skutečný uzel bývá jinak tvarovaný než kreslený). Celá regata pak
   * vychází zhruba stejně dlouhá jako šablona; list dole je pod vestou.
   */
  const sS = uzelT / Math.max(1, n.uzelSirka);
  const sV = n.krcek ? vyskaUzluT / n.krcek : sS;
  const s = Math.sqrt(sS * Math.min(Math.max(sV, sS * 0.75), sS * 1.33));
  const dw = Math.max(1, Math.round(rw * s)); const dh = Math.max(1, Math.round(rh * s));
  let mensi = kus;
  while (mensi.sirka > dw * 2 && mensi.vyska > dh * 2) mensi = px.zmensi(mensi, 2);
  mensi = px.prevzorkuj(mensi, dw, dh);
  const dx = Math.round(stredT - (n.uzelStred - rx) * s);
  const out = novyObraz(W, H);
  /* Horní okraj fotky (stín pásku, kus krku figuríny) o kousek nad šablonu — ořízne ho obrys šablony */
  const nahoru = Math.round(dh * 0.012);
  for (let y = 0; y < dh; y++) {
    const ty = t.y - nahoru + y;
    if (ty < 0 || ty >= H) continue;
    for (let x = 0; x < dw; x++) {
      const tx = dx + x;
      if (tx < 0 || tx >= W) continue;
      const si = (y * dw + x) * 4; const ti = (ty * W + tx) * 4;
      for (let k = 0; k < 4; k++) out.body[ti + k] = mensi.body[si + k];
    }
  }
  /*
   * Obrys podle šablony: uzel na fotce je nahoře rovně uříznutý (pásek)
   * a širší, než kam patří pod límec — v kabině pak trčel přes límec
   * do krku. Šablona je kreslená pod límec, takže regata smí jen do ní
   * (o bod víc, ať se nezúží). List je na fotce užší než šablona, ten
   * zůstává svůj.
   */
  const meze = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let m = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx2 = -1; dx2 <= 1; dx2++) {
      const xx = x + dx2; const yy = y + dy;
      if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
      m = Math.max(m, tvar.body[(yy * W + xx) * 4 + 3]);
    }
    meze[y * W + x] = m;
  }
  for (let i = 0; i < W * H; i++) out.body[i * 4 + 3] = Math.min(out.body[i * 4 + 3], meze[i]);
  return out;
}
