/**
 * Kšandy bez AI: kovové díly, kožená poutka, látka pásku.
 *
 * Patrik (2. 12.): „spony kšand jsou nerealistické, takhle nevypadají,
 * navíc některé kšandy mají i kožená poutka" a „velká část vzorů je
 * špatně". Rozbor katalogu (vzorky z 26. 11.): u 247 z 249 kšand byl
 * jako „látka" vyříznutý kus spony, koženého poutka s nýty, mezery mezi
 * pásky nebo křížení na zádech — protože první fotka kšand je detail
 * spony a hledání látky vzalo, co bylo bez pozadí.
 *
 * Tady se proto kreslí:
 *  - **kovové díly** podle tvaru pásků na postavě: posuvná přezka zhruba
 *    ve třetině délky (plochý chromovaný rámeček s průřezem, trochu širší
 *    než pásek, se stínem pod sebou) a dole klip na kalhoty (chrom,
 *    kloub, zuby). Velikost je ve skutečných centimetrech.
 *  - **kožené poutko** (hnědé, tmavě hnědé, koňakové, černé, bílé), když
 *    ho výrobek má — pozná se ze štítku „Pravá … kůže" nebo z názvu
 *    („s hnědou pravou kůží"), ne z popisu: kůže s prošitím a nýtem, pod
 *    ní kroužek a klip.
 *  - **látka pásku**: vzorek z fotky, jen když opravdu je látka (žádný
 *    lesk kovu, žádné pozadí, rovnoměrná barva po řádcích i sloupcích);
 *    jinak jemný diagonální úplet pruženky v barvě výrobku.
 */
import { Obraz, novyObraz } from './png';
import { hardLight } from '../../shared/zkusebna';

export type Kuze = 'hneda' | 'tmave-hneda' | 'konak' | 'cerna' | 'bila' | null;

const bezDiakritiky = (t: string) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Barva kůže ze slov kolem („tmavě hnědou pravou kůží", „Pravá koňaková kůže"). */
function barvaKuze(t: string): Exclude<Kuze, null> {
  if (/cern|black/.test(t)) return 'cerna';
  if (/konak|cognac|kona/.test(t)) return 'konak';
  if (/tmave ?hned|dark ?brown|cokolad/.test(t)) return 'tmave-hneda';
  if (/\bbil|white/.test(t)) return 'bila';
  return 'hneda';
}

/**
 * Kožená poutka na koncích (nad klipy) — z názvu výrobku.
 *
 * Patrik (2. 12.): „tyto široké kšandy nemají kožená poutka" (PSS120BR).
 * Popis takových kšand zmiňuje „střed z eko kůže" — to je díl na zádech,
 * zepředu není vidět. Poutka mají jen kšandy „s … pravou kůží" (řada
 * PSSK a sady se štítkem „Pravá … kůže"), proto se kůže pozná z názvu
 * (nebo štítku, viz kuzeZProduktu), ne z kteréhokoli slova „kůže" v popisu.
 */
export function kuzeZTextu(text: string): Kuze {
  const t = bezDiakritiky(text);
  if (/\beko[ -]?(kuz|koz|leather)|bez kozen|kozenk/.test(t) && !/prav\S* (\S+ )?kuz|kozen\S* pout/.test(t)) return null;
  const m = /(\S+\s+){0,3}(kuzi|kuze|kozen\S*|leather)(\s+\S+){0,2}/.exec(t);
  if (!m) return null;
  /* „doplňky z kůže", „kožené boty" — o výrobku nic neříká */
  if (/dopl|bot|pasek|opask|rukavic/.test(m[0])) return null;
  return barvaKuze(m[0]);
}

/**
 * Kožená poutka z údajů výrobku: aktivní štítek „Pravá … kůže" v exportu
 * e-shopu (80 výrobků — řada PSSK a sady LXS s koženými konci), jinak
 * název. Popis se nečte: „střed z eko kůže", „bez kožených prvků",
 * „hodí se ke koženým botám" poutka neznamenají.
 */
export function kuzeZProduktu(rawXml: string, nazev: string): Kuze {
  for (const stitek of String(rawXml ?? '').match(/<LABEL>[\s\S]*?<\/LABEL>/g) ?? []) {
    const jmeno = /<NAME>([^<]*)<\/NAME>/.exec(stitek)?.[1] ?? '';
    const aktivni = /<ACTIVE_YN>\s*1\s*<\/ACTIVE_YN>/.test(stitek);
    const t = bezDiakritiky(jmeno);
    if (aktivni && /kuze|leather/.test(t) && !/eko/.test(t)) {
      /* Název s barvou kůže má přednost (PSSK120PTH2: štítek černá, název „tmavě hnědou") */
      const zNazvu = kuzeZTextu(nazev);
      return zNazvu && /(cern|hned|konak|bil)\S* (\S+ )?(kuz|koz)/.test(bezDiakritiky(nazev)) ? zNazvu : barvaKuze(t);
    }
  }
  return kuzeZTextu(nazev);
}

/* ---------------------------------------------------------- tvar pásků */

export interface Pasek {
  top: number; bot: number;
  /** Po řádcích: levý a pravý okraj pásku (−1 = řádek bez pásku) */
  x0: Int32Array; x1: Int32Array;
}

/** Dva přední pásky ze šablony (průhlednost > 128): souvislé svislé kusy. */
export function pasky(tvar: Obraz): Pasek[] {
  const { sirka: W, vyska: H, body } = tvar;
  const m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = body[i * 4 + 3] > 128 ? 1 : 0;
  const lbl = new Int32Array(W * H);
  const out: { area: number; top: number; bot: number; id: number }[] = [];
  let id = 0;
  const stack = new Int32Array(W * H);
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || lbl[s]) continue;
    id += 1; let sp = 0; stack[sp++] = s; lbl[s] = id;
    let area = 0; let top = H; let bot = 0;
    while (sp) {
      const i = stack[--sp]; area += 1;
      const y = (i / W) | 0; const x = i - y * W;
      if (y < top) top = y; if (y > bot) bot = y;
      if (x > 0 && m[i - 1] && !lbl[i - 1]) { lbl[i - 1] = id; stack[sp++] = i - 1; }
      if (x < W - 1 && m[i + 1] && !lbl[i + 1]) { lbl[i + 1] = id; stack[sp++] = i + 1; }
      if (y > 0 && m[i - W] && !lbl[i - W]) { lbl[i - W] = id; stack[sp++] = i - W; }
      if (y < H - 1 && m[i + W] && !lbl[i + W]) { lbl[i + W] = id; stack[sp++] = i + W; }
    }
    out.push({ area, top, bot, id });
  }
  return out.filter(c => c.bot - c.top > H * 0.15).sort((a, b) => b.area - a.area).slice(0, 2).map(c => {
    const x0 = new Int32Array(H).fill(-1); const x1 = new Int32Array(H).fill(-1);
    for (let y = c.top; y <= c.bot; y++) {
      for (let x = 0; x < W; x++) {
        if (lbl[y * W + x] !== c.id) continue;
        if (x0[y] < 0) x0[y] = x;
        x1[y] = x;
      }
    }
    return { top: c.top, bot: c.bot, x0, x1 };
  });
}

/** Střed a polovina šířky pásku v řádku (od nejbližšího řádku, kde pásek je). */
function radek(p: Pasek, y: number): { cx: number; hw: number } {
  let yy = Math.max(p.top, Math.min(p.bot, Math.round(y)));
  for (let d = 0; d < 40 && p.x0[yy] < 0; d++) yy = Math.max(p.top, Math.min(p.bot, yy + (d % 2 ? d : -d)));
  return { cx: (p.x0[yy] + p.x1[yy] + 1) / 2, hw: Math.max(1, (p.x1[yy] - p.x0[yy] + 1) / 2) };
}

/**
 * Konce obou pásků (střed, řádek konce, polovina šířky) — sem přijdou
 * koncovky. `sklon` = posun středu pásku na řádek dolů ve spodní části.
 *
 * Patrik (20. 12.: „u kojence jsou rozbité klipy u kšand"): pásky
 * kojence jdou šikmo a šablona je dole uříznutá našikmo — střed
 * posledních řádků byl o půl šířky pásku vedle a spona visela svisle
 * vedle pásku. Střed i sklon se proto berou z přímky proložené spodní
 * částí pásku (bez zúženého konce), ne z posledního řádku.
 */
export function konceKsand(tvar: Obraz): { cx: number; y: number; hw: number; sklon: number }[] {
  return pasky(tvar).map(konecPasku);
}

/**
 * O kolik cm by spona nakreslená po staru (svisle pod posledním řádkem
 * pásku) byla vedle té nové — kde je to vidět, kreslí se kšandy znovu.
 */
export function posunSpony(tvar: Obraz, naCm: number): number {
  let nej = 0;
  for (const p of pasky(tvar)) {
    const stary = radek(p, p.bot - 3).cx;
    const k = konecPasku(p);
    const y0 = p.bot - 1.2 * naCm;
    const nahore = Math.abs(k.cx + k.sklon * (y0 - k.y) - stary);
    /* Spodek spony (~2,5 cm) se po pásku natočí */
    const dole = Math.abs(k.cx + k.sklon * (y0 + 2.5 * naCm - k.y) - stary);
    nej = Math.max(nej, nahore, dole);
  }
  return nej / Math.max(1, naCm);
}

function konecPasku(p: Pasek): { cx: number; y: number; hw: number; sklon: number } {
  const r = radek(p, p.bot - 3);
  const h = p.bot - p.top;
  const rady: { y: number; cx: number; w: number }[] = [];
  for (let y = Math.max(p.top, p.bot - Math.round(h * 0.4)); y <= p.bot; y++) {
    if (p.x0[y] < 0) continue;
    rady.push({ y, cx: (p.x0[y] + p.x1[y] + 1) / 2, w: p.x1[y] - p.x0[y] + 1 });
  }
  const sirky = rady.map(one => one.w).sort((x, y) => x - y);
  const typicka = sirky.length ? sirky[Math.floor(sirky.length / 2)] : 0;
  /* Jen řádky v plné šířce — zúžený (našikmo uříznutý) konec by střed posunul */
  const plne = rady.filter(one => one.w >= typicka * 0.8 && one.w <= typicka * 1.25);
  if (plne.length < 6) return { cx: r.cx, y: p.bot, hw: r.hw, sklon: 0 };
  let sy = 0; let sx = 0; let syy = 0; let sxy = 0; const n = plne.length;
  for (const one of plne) { sy += one.y; sx += one.cx; syy += one.y * one.y; sxy += one.y * one.cx; }
  const jm = n * syy - sy * sy;
  const b = jm > 0 ? (n * sxy - sy * sx) / jm : 0;
  const sklon = Math.max(-0.5, Math.min(0.5, b));
  const cx = (sx - sklon * sy) / n + sklon * p.bot;
  return { cx, y: p.bot, hw: Math.max(1, typicka / 2), sklon };
}

/* ---------------------------------------------------------- kreslení */

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
/** Pokrytí bodu obdélníkem se zaoblenými rohy (vzdálenost ke hraně, ½ bodu vyhlazení). */
function zaobleny(px: number, py: number, cx: number, cy: number, hw: number, hh: number, r: number): number {
  const qx = Math.abs(px - cx) - (hw - r); const qy = Math.abs(py - cy) - (hh - r);
  const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  return 1 - smooth(-0.5, 0.5, d);
}
/** Chrom: jas podle polohy napříč válcovým profilem (0–1) — dva odlesky, tmavší střed. */
function chrom(t: number, sklon = 0): number {
  const s = 0.55 + 0.35 * Math.exp(-((t - 0.22) ** 2) / 0.006) + 0.25 * Math.exp(-((t - 0.78) ** 2) / 0.01) - 0.18 * Math.exp(-((t - 0.5) ** 2) / 0.02);
  return Math.max(0, Math.min(1, s + sklon));
}
const sum = (x: number, y: number) => {
  const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

function pis(o: Obraz, x: number, y: number, rgb: [number, number, number], a: number): void {
  if (a <= 0 || x < 0 || y < 0 || x >= o.sirka || y >= o.vyska) return;
  const i = (y * o.sirka + x) * 4;
  const A = o.body[i + 3] / 255;
  const na = a + A * (1 - a);
  if (na <= 0) return;
  for (let k = 0; k < 3; k++) o.body[i + k] = Math.round((rgb[k] * a + o.body[i + k] * A * (1 - a)) / na);
  o.body[i + 3] = Math.round(na * 255);
}

const KUZE: Record<Exclude<Kuze, null>, [number, number, number]> = {
  hneda: [104, 66, 40], 'tmave-hneda': [64, 40, 27], konak: [146, 84, 42], cerna: [34, 30, 29], bila: [226, 222, 214]
};

/**
 * Kovové díly (a kožená poutka) pro oba přední pásky. Vrací průhlednou
 * vrstvu velikosti tvaru, která jde přes látku. `naCm` = bodů na cm.
 */
export function kovKsand(tvar: Obraz, naCm: number, kuze: Kuze = null, koncovky = true): Obraz {
  const out = novyObraz(tvar.sirka, tvar.vyska);
  const cm = (n: number) => n * naCm;
  for (const p of pasky(tvar)) {
    const delka = p.bot - p.top;
    /* Posuvná přezka zhruba ve dvou pětinách viditelné délky */
    const yA = p.top + delka * 0.4;
    const { cx: ax, hw: ahw } = radek(p, yA);
    const hA = Math.max(cm(1.15), ahw * 0.62);
    const pres = cm(0.14);
    const rA = { cx: ax, cy: yA, hw: ahw + pres, hh: hA / 2 };
    /* Stín pod přezkou na pásku */
    for (let y = Math.floor(rA.cy + rA.hh); y < rA.cy + rA.hh + cm(0.35); y++) {
      const { cx, hw } = radek(p, y);
      const s = 1 - (y - (rA.cy + rA.hh)) / cm(0.35);
      for (let x = Math.floor(cx - hw); x <= cx + hw; x++) pis(out, x, y, [0, 0, 0], 0.28 * s);
    }
    for (let y = Math.floor(rA.cy - rA.hh - 2); y <= rA.cy + rA.hh + 2; y++) {
      for (let x = Math.floor(rA.cx - rA.hw - 2); x <= rA.cx + rA.hw + 2; x++) {
        const a = zaobleny(x + 0.5, y + 0.5, rA.cx, rA.cy, rA.hw, rA.hh, cm(0.12));
        if (a <= 0) continue;
        const t = (y + 0.5 - (rA.cy - rA.hh)) / (2 * rA.hh);
        let j = chrom(t, ((x - rA.cx) / rA.hw) * -0.06);
        /* Průřez, kterým jde pásek: tmavá štěrbina uprostřed */
        const sterb = zaobleny(x + 0.5, y + 0.5, rA.cx, rA.cy + rA.hh * 0.05, rA.hw * 0.78, Math.max(1, cm(0.07)), cm(0.05));
        j = j * (1 - 0.75 * sterb);
        /* Hrana rámečku o kousek tmavší */
        const hrana = 1 - zaobleny(x + 0.5, y + 0.5, rA.cx, rA.cy, rA.hw - 1, rA.hh - 1, cm(0.1));
        j *= 1 - 0.25 * hrana;
        const v = Math.round(60 + 190 * j);
        pis(out, x, y, [v, v, Math.min(255, v + 6)], a);
      }
    }

    /* Koncovky z fotky výrobku (ksandyfoto) — tady jen přezka */
    if (!koncovky) continue;
    /* Dole: kožené poutko (volitelně), kroužek, klip */
    const y0 = p.bot;
    const { cx: bx, hw: bhw } = radek(p, y0 - cm(0.3));
    let klipOd = y0 - cm(0.15);
    if (kuze) {
      const barva = KUZE[kuze];
      const tw = bhw * 0.94; const tTop = y0 - cm(2.3); const tBot = y0 + cm(1.9);
      const tcy = (tTop + tBot) / 2; const thh = (tBot - tTop) / 2;
      for (let y = Math.floor(tTop - 2); y <= tBot + 2; y++) {
        for (let x = Math.floor(bx - tw - 2); x <= bx + tw + 2; x++) {
          /* Spodní rohy kulaté (zaoblení půl šířky), horní rovné pod páskem */
          const spodni = y > tcy;
          const a = spodni ? zaobleny(x + 0.5, y + 0.5, bx, tcy, tw, thh, Math.min(tw * 0.55, cm(0.8))) : zaobleny(x + 0.5, y + 0.5, bx, tcy, tw, thh, 1);
          if (a <= 0) continue;
          const d = Math.min(tw - Math.abs(x + 0.5 - bx), tBot - (y + 0.5), (y + 0.5) - tTop);
          /* Prošití: světlejší čárkovaná linka 0,2 cm od kraje (po stranách a dole) */
          const steh = Math.abs(d - cm(0.2)) < Math.max(0.6, cm(0.03)) && Math.floor((y + x) / Math.max(2, cm(0.18))) % 2 === 0 && (y + 0.5) > tTop + cm(0.4);
          const hrana = 1 - smooth(0, cm(0.12), d);
          const zrno = (sum(x, y) - 0.5) * 10;
          const svetlo = 1 + 0.12 * (1 - (x - (bx - tw)) / (2 * tw)) - 0.35 * hrana;
          const c: [number, number, number] = steh ? (barva[0] > 180 ? [barva[0] - 45, barva[1] - 45, barva[2] - 40] : [Math.min(255, barva[0] + 70), Math.min(255, barva[1] + 60), Math.min(255, barva[2] + 45)])
            : [barva[0] * svetlo + zrno, barva[1] * svetlo + zrno, barva[2] * svetlo + zrno].map(v => Math.max(0, Math.min(255, Math.round(v)))) as [number, number, number];
          pis(out, x, y, c, a);
        }
      }
      /* Nýt */
      const ny = y0 - cm(0.35); const nr = Math.max(2, cm(0.26));
      for (let y = Math.floor(ny - nr - 1); y <= ny + nr + 1; y++) {
        for (let x = Math.floor(bx - nr - 1); x <= bx + nr + 1; x++) {
          const d = Math.hypot(x + 0.5 - bx, y + 0.5 - ny);
          const a = 1 - smooth(nr - 0.6, nr + 0.4, d);
          if (a <= 0) continue;
          const l = 1 - Math.hypot(x + 0.5 - (bx - nr * 0.35), y + 0.5 - (ny - nr * 0.35)) / (nr * 1.6);
          const v = Math.round(90 + 165 * Math.max(0, l));
          pis(out, x, y, [v, v, v], a);
        }
      }
      klipOd = tBot - cm(0.25);
    }
    /* Kroužek / spojka nad klipem */
    const kw = Math.min(bhw * 0.75, cm(1.1));
    const kh = Math.max(cm(0.32), 2);
    for (let y = Math.floor(klipOd - 2); y <= klipOd + kh + 2; y++) {
      for (let x = Math.floor(bx - kw - 2); x <= bx + kw + 2; x++) {
        const a = zaobleny(x + 0.5, y + 0.5, bx, klipOd + kh / 2, kw, kh / 2, kh / 2);
        if (a <= 0) continue;
        const v = Math.round(70 + 180 * chrom((y + 0.5 - klipOd) / kh));
        pis(out, x, y, [v, v, v + 4], a);
      }
    }
    /* Klip: chromovaný, nahoře kloub, dole zuby */
    const cTop = klipOd + kh * 0.7; const cH = cm(2.4);
    const cW = Math.min(bhw * 1.0, cm(1.6));
    for (let y = Math.floor(cTop - 2); y <= cTop + cH + 2; y++) {
      const t = (y + 0.5 - cTop) / cH;
      const hw = cW * (1 - 0.12 * Math.max(0, t));
      for (let x = Math.floor(bx - cW - 2); x <= bx + cW + 2; x++) {
        const a = zaobleny(x + 0.5, y + 0.5, bx, cTop + cH / 2, hw, cH / 2, cm(0.25));
        if (a <= 0) continue;
        const u = (x + 0.5 - (bx - hw)) / (2 * hw);
        /* Plochý plech: rovnoměrný lesk s jedním šikmým odleskem, ne válec */
        let j = 0.58 + 0.22 * Math.exp(-((u - 0.3 + t * 0.15) ** 2) / 0.02) - 0.12 * Math.abs(2 * u - 1) ** 3 - 0.08 * t;
        /* Kloub: tmavší pruh ve čtvrtině výšky */
        if (Math.abs(t - 0.24) < 0.05) j *= 0.55;
        /* Zuby: spodní pětina, střídavé svislé proužky */
        if (t > 0.8) j = (Math.floor((x - bx) / Math.max(1.5, cm(0.12))) % 2 === 0 ? 0.25 : 0.45) * (1.1 - t * 0.3);
        const v = Math.round(55 + 195 * j);
        pis(out, x, y, [v, v, Math.min(255, v + 5)], a);
      }
    }
  }
  /* Stín pod kovem a kůží: posunutý dolů a doprava, rozmazaný */
  const W = out.sirka; const H = out.vyska;
  const dx = Math.round(cm(0.06)); const dy = Math.round(cm(0.12)); const rb = Math.max(1, Math.round(cm(0.1)));
  const a0 = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = x - dx; const sy = y - dy;
    if (sx >= 0 && sy >= 0 && sx < W && sy < H) a0[y * W + x] = out.body[(sy * W + sx) * 4 + 3] / 255;
  }
  const tmp = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0; let n = 0;
    for (let k = -rb; k <= rb; k++) { const xx = x + k; if (xx >= 0 && xx < W) { v += a0[y * W + xx]; n += 1; } }
    tmp[y * W + x] = v / n;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0; let n = 0;
    for (let k = -rb; k <= rb; k++) { const yy = y + k; if (yy >= 0 && yy < H) { v += tmp[yy * W + x]; n += 1; } }
    const i = (y * W + x) * 4;
    const st = (v / n) * 0.35;
    const A = out.body[i + 3] / 255;
    if (st <= 0 || A >= 0.999) continue;
    /* Stín pod existující vrstvu: výsledná průhlednost a barva */
    const na = A + st * (1 - A);
    for (let k = 0; k < 3; k++) out.body[i + k] = Math.round((out.body[i + k] * A) / na);
    out.body[i + 3] = Math.round(na * 255);
  }
  return out;
}

/* ---------------------------------------------------------- látka */

/**
 * Jemný diagonální úplet pruženky v barvě výrobku, se světlem šablony.
 * Rozteč žebrování ~1,2 mm, kraje pásku o kousek tmavší (lemovací kraj).
 */
export function tkaninaPasku(tvar: Obraz, rgb: [number, number, number], naCm: number): Obraz {
  const { sirka: W, vyska: H, body } = tvar;
  const out = novyObraz(W, H);
  const geom = pasky(tvar);
  const roztec = Math.max(1.6, 0.12 * naCm);
  /*
   * Světlo šablony se násobí poměrem k průměru (ne hardLight): průměr
   * pásku zůstane v barvě výrobku. HardLight na světlé šabloně bordó
   * zesvětlil do sytě červené (Patrik, 2. 12., sada LXS120V17).
   */
  let svetlo = 0; let n = 0;
  for (let i = 0; i < body.length; i += 4) if (body[i + 3] > 200) { svetlo += body[i]; n++; }
  const prumer = n ? svetlo / n : 128;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const a = body[i + 3];
      if (!a) continue;
      /* Diagonála podle pásku: úhel ~ 35° */
      const s = (x * 0.57 + y) / roztec;
      const zebro = 0.5 - 0.5 * Math.cos(2 * Math.PI * s);
      const nit = (sum(Math.floor(x / Math.max(1, roztec * 0.5)), Math.floor(y / Math.max(1, roztec * 0.5))) - 0.5) * 0.06;
      let k = 0.92 + 0.16 * zebro + nit;
      for (const p of geom) {
        if (y < p.top || y > p.bot || p.x0[y] < 0 || x < p.x0[y] || x > p.x1[y]) continue;
        const okraj = Math.min(x - p.x0[y], p.x1[y] - x);
        if (okraj < 0.12 * naCm) k *= 0.9;
      }
      /* Poměr světla: stín tmavší, odlesk světlejší — s mírou, ať se barva neztratí */
      const f = Math.max(0.45, Math.min(1.6, 1 + (body[i] / prumer - 1) * 1.3));
      for (let c = 0; c < 3; c++) out.body[i + c] = Math.max(0, Math.min(255, Math.round(rgb[c] * k * f + (f > 1 ? (f - 1) * 40 : 0))));
      out.body[i + 3] = a;
    }
  }
  return out;
}

/**
 * Je vzorek opravdu látka pásku? Odmítne kus spony nebo nýtu (lesklé
 * body bez barvy), pozadí (bílé), mezeru mezi pásky nebo kůži (velký
 * rozdíl barvy po řádcích či sloupcích proti mediánu).
 */
export function kontrolaVzorkuPasku(o: Obraz, barva?: [number, number, number] | null): { ok: boolean; duvod: string } {
  const { sirka: W, vyska: H, body } = o;
  if (W < 8 || H < 8) return { ok: false, duvod: 'malý vzorek' };
  let lesk = 0; let bila = 0;
  const radky = new Float64Array(H * 3); const sloupce = new Float64Array(W * 3);
  const L = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
  let svetla = barva ? L(...barva) > 175 : false;
  let soucet = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const r = body[i]; const g = body[i + 1]; const b = body[i + 2];
    const mx = Math.max(r, g, b); const mn = Math.min(r, g, b);
    const sat = mx ? (mx - mn) / mx : 0;
    const l = L(r, g, b);
    soucet += l;
    if (l > 205 && sat < 0.18) lesk += 1;
    if (l > 228 && sat < 0.1) bila += 1;
    radky[y * 3] += r; radky[y * 3 + 1] += g; radky[y * 3 + 2] += b;
    sloupce[x * 3] += r; sloupce[x * 3 + 1] += g; sloupce[x * 3 + 2] += b;
  }
  if (!barva) svetla = soucet / (W * H) > 175;
  const n = W * H;
  if (!svetla && lesk / n > 0.02) return { ok: false, duvod: 'lesk kovu (spona nebo nýt)' };
  if (!svetla && bila / n > 0.01) return { ok: false, duvod: 'pozadí ve vzorku' };
  const odchylka = (pole: Float64Array, pocet: number, delitel: number) => {
    const ch = [0, 1, 2].map(k => Array.from({ length: pocet }, (_, i) => pole[i * 3 + k] / delitel).sort((a, b) => a - b)[pocet >> 1]);
    let max = 0;
    for (let i = 0; i < pocet; i++) {
      const d = Math.abs(pole[i * 3] / delitel - ch[0]) + Math.abs(pole[i * 3 + 1] / delitel - ch[1]) + Math.abs(pole[i * 3 + 2] / delitel - ch[2]);
      if (d > max) max = d;
    }
    return max;
  };
  if (odchylka(radky, H, W) > 70 || odchylka(sloupce, W, H) > 70) return { ok: false, duvod: 'nerovnoměrný (kůže, mezera nebo křížení pásků)' };
  /*
   * Cizí věc u kraje výřezu (roh motýlka přes pásek — LXS120V89): body
   * hodně jiné barvy než medián, nahuštěné u okraje. Vzor pásku je
   * rozložený rovnoměrně, tak ten neprojde jako „cizí".
   */
  const med = [0, 1, 2].map(k => {
    const v: number[] = [];
    for (let i = 0; i < n; i += 3) v.push(body[i * 4 + k]);
    v.sort((a, b) => a - b);
    return v[v.length >> 1];
  });
  /* Odstín mediánu (podíly složek) — porovnává se odstín, ne jas */
  const ms = med[0] + med[1] + med[2] + 1;
  const mr = med[0] / ms; const mg = med[1] / ms; const mb = med[2] / ms;
  /* Po stranách (horní, dolní, levá, pravá čtvrtina) proti středu */
  const strany = [0, 0, 0, 0]; const stranyN = [0, 0, 0, 0]; let stredN = 0; let stredCizi = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    /* Jiný jas, nebo jiný odstín (šedý motýlek na bordó pásku má skoro stejný jas) */
    const dJas = Math.abs(body[i] - med[0]) + Math.abs(body[i + 1] - med[1]) + Math.abs(body[i + 2] - med[2]);
    const suma = body[i] + body[i + 1] + body[i + 2] + 1;
    const dOdstin = suma < 45 ? 0 : (Math.abs(body[i] / suma - mr) + Math.abs(body[i + 1] / suma - mg) + Math.abs(body[i + 2] / suma - mb)) * 100;
    const cizi = dJas > 150 || dOdstin > 14 ? 1 : 0;
    const fx = x / W; const fy = y / H;
    if (fy < 0.25) { strany[0] += cizi; stranyN[0] += 1; }
    if (fy >= 0.75) { strany[1] += cizi; stranyN[1] += 1; }
    if (fx < 0.25) { strany[2] += cizi; stranyN[2] += 1; }
    if (fx >= 0.75) { strany[3] += cizi; stranyN[3] += 1; }
    if (fx >= 0.25 && fx < 0.75 && fy >= 0.25 && fy < 0.75) { stredN += 1; stredCizi += cizi; }
  }
  const fs = stredCizi / Math.max(1, stredN);
  const fk = Math.max(...strany.map((v, k) => v / Math.max(1, stranyN[k])));
  if (fk > 0.05 && fk > fs * 3 + 0.01) return { ok: false, duvod: 'cizí věc u kraje (motýlek nebo spona přes pásek)' };
  return { ok: true, duvod: '' };
}

/**
 * Světlo pásku bez vodorovných čar. Šablona měla pod posuvkou „konec
 * zdvojeného pásku" — tmavou vodorovnou linku, která na modelu vypadala
 * jako zlom látky (Patrik, 2. 12.: „ten zlom látky kousek pod sponou…
 * u všeho taková horizontální linka"). Průměr světla každého řádku se
 * srovná na plynulou křivku (medián okolních řádků); stínování napříč
 * páskem (prošitý kraj, zaoblení) zůstane.
 */
export function vyhladSvetloPasku(tvar: Obraz, naCm: number): Obraz {
  const out: Obraz = { sirka: tvar.sirka, vyska: tvar.vyska, body: Uint8Array.from(tvar.body) };
  const W = tvar.sirka;
  void naCm;
  for (const p of pasky(tvar)) {
    /*
     * Po „sloupcích pásku" (vzdálenost od levého kraje pásku v daném
     * řádku): světlo podél pásku se proloží parabolou a odchylky od ní
     * (linka, schod zdvojeného úseku) se srovnají. Šikmá linka tak padne
     * do správných řádků v každém sloupci zvlášť; žebrování napříč
     * páskem a celkový průběh světla zůstanou.
     */
    let sirkaMax = 0;
    for (let y = p.top; y <= p.bot; y++) if (p.x0[y] >= 0) sirkaMax = Math.max(sirkaMax, p.x1[y] - p.x0[y] + 1);
    const delka = p.bot - p.top + 1;
    for (let u = 0; u < sirkaMax; u++) {
      let S0 = 0, S1 = 0, S2 = 0, S3 = 0, S4 = 0, T0 = 0, T1 = 0, T2 = 0;
      for (let y = p.top; y <= p.bot; y++) {
        if (p.x0[y] < 0 || p.x0[y] + u > p.x1[y]) continue;
        const i = (y * W + p.x0[y] + u) * 4;
        if (tvar.body[i + 3] <= 128) continue;
        const t = (y - p.top) / delka; const v = tvar.body[i];
        S0 += 1; S1 += t; S2 += t * t; S3 += t ** 3; S4 += t ** 4; T0 += v; T1 += v * t; T2 += v * t * t;
      }
      if (S0 < 10) continue;
      const det3 = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
      const M = [[S0, S1, S2], [S1, S2, S3], [S2, S3, S4]];
      const D = det3(M);
      const k = Math.abs(D) < 1e-9 ? [T0 / S0, 0, 0] : [0, 1, 2].map(j => det3(M.map((r, ri) => r.map((v, c) => (c === j ? [T0, T1, T2][ri] : v)))) / D);
      for (let y = p.top; y <= p.bot; y++) {
        if (p.x0[y] < 0 || p.x0[y] + u > p.x1[y]) continue;
        const i = (y * W + p.x0[y] + u) * 4;
        if (tvar.body[i + 3] <= 128) continue;
        const t = (y - p.top) / delka;
        /* Konce (ohyb přes rameno, přehyb u klipu) nechat — tam stín patří */
        if (t < 0.06 || t > 0.94) continue;
        const posun = Math.max(-25, Math.min(25, k[0] + k[1] * t + k[2] * t * t - tvar.body[i]));
        /* Jemná struktura (žebrování, šum) zůstane: srovná se jen to, co je hrubší než pár bodů */
        for (let c = 0; c < 3; c++) out.body[i + c] = Math.max(0, Math.min(255, Math.round(out.body[i + c] + posun)));
      }
    }
  }
  return out;
}
