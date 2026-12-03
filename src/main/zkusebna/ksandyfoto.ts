/**
 * Kšandy z fotky výrobku: koncovky (klip, kožené poutko, otvírák…)
 * a pruh látky ve skutečné velikosti.
 *
 * Patrik (3. 12.): „špatně to rozeznává, zda kšandy mají nebo nemají
 * kožená poutka" a „složitější vzory kšand to nezvládá". Rozbor katalogu
 * (fotky všech 277 kšand): koncovky jsou mnohem rozmanitější, než se dá
 * nakreslit — hnědá, koňaková, tmavě hnědá, černá i šedá kůže s nýtem,
 * zlaté klipy, pivní kšandy s otvírákem, klávesy piana, poutka na
 * knoflíky. Potisk (kačeři, klávesy, kostky) se ze čtverečku vzorku
 * neposkládá.
 *
 * První fotka kšand je ale skoro vždy stejná: dva pásky svisle shora
 * dolů na bílém pozadí a dole koncovky zepředu. Tady se z ní proto:
 *  - najdou oba pásky (dva stejně široké sloupce),
 *  - u každého místo, kde končí látka (změní se šířka nebo barva),
 *  - vyřízne koncovka pod tím místem — tak, jak je, i s kůží a kovem,
 *  - vezme pruh látky nad ní (srovnaný na obdélník) a změří se, kolik
 *    bodů je centimetr (šířka pásku je známá z varianty).
 * Kabina koncovku přiloží na konec pásku a pruh namapuje podél pásku.
 */
import { Obraz, novyObraz } from './png';
import * as px from './pixely';

export interface KoncovkaZFotky {
  /** Vyříznutá koncovka (RGBA), nahoře konec látky, dole spodek klipu */
  koncovka: Obraz;
  /** Šířka pásku v bodech koncovky (kvůli měřítku) */
  sirkaPasku: number;
  /** Pruh látky nad koncovkou, srovnaný: šířka = šířka pásku */
  pruh: Obraz;
  /** Jak jisté to je (0–1) */
  jistota: number;
}

interface Sloupec { x0: number; x1: number }

/** Úseky masky v řádku */
function useky(m: Uint8Array, w: number, y: number): Sloupec[] {
  const out: Sloupec[] = [];
  let od = -1;
  for (let x = 0; x <= w; x++) {
    const v = x < w && m[y * w + x];
    if (v && od < 0) od = x;
    if (!v && od >= 0) { out.push({ x0: od, x1: x - 1 }); od = -1; }
  }
  return out;
}



/**
 * Pozadí: od okraje souvisle body blízké barvě pozadí (medián okraje).
 * Ne zaplavení po malých krocích (pozadiOdKraje) — to přes měkký přechod
 * vyteklo do světlých a hladkých pásků (tyrkysové, pudrové, krémové).
 */
function maskaPozadi(f: Obraz, mez = 34): Uint8Array {
  const { sirka: w, vyska: h, body } = f;
  const kraj: number[] = [];
  for (let x = 0; x < w; x++) kraj.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y++) kraj.push(y * w, y * w + w - 1);
  const med = [0, 1, 2].map(c => kraj.map(i => body[i * 4 + c]).sort((a, b) => a - b)[kraj.length >> 1]);
  const blizko = (i: number) => Math.abs(body[i * 4] - med[0]) + Math.abs(body[i * 4 + 1] - med[1]) + Math.abs(body[i * 4 + 2] - med[2]) <= mez;
  const poz = new Uint8Array(w * h);
  const fronta = new Int32Array(w * h); let hlava = 0; let konec = 0;
  for (const i of kraj) if (!poz[i] && blizko(i)) { poz[i] = 1; fronta[konec++] = i; }
  while (hlava < konec) {
    const i = fronta[hlava++]; const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i >= w ? i - w : -1, i < (h - 1) * w ? i + w : -1]) {
      if (j < 0 || poz[j] || !blizko(j)) continue;
      poz[j] = 1; fronta[konec++] = j;
    }
  }
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = poz[i] ? 0 : 255;
  return m;
}

/**
 * Najde na fotce dva pásky a jejich koncovky. `fotka` v plném rozlišení;
 * hledá se na zmenšené, vyřezává z plné.
 */
export function koncovkyZFotky(fotka: Obraz): KoncovkaZFotky | null {
  if (fotka.sirka < 200 || fotka.vyska < 200) return null;
  const krok = Math.max(1, Math.round(Math.max(fotka.sirka, fotka.vyska) / 600));
  const f = krok > 1 ? px.zmensi(fotka, krok) : fotka;
  const { sirka: w, vyska: h } = f;
  const m = maskaPozadi(f);
  /* Pásky přicházejí shora: v horní desetině dva stejně široké úseky */
  /* Pásky bývají uříznuté horním okrajem; když ne (mezera nad nimi), hledá se první řádek se dvěma úseky */
  let yH = -1; let horni: Sloupec[] = [];
  for (let y = Math.round(h * 0.03); y < h * 0.35; y += 2) {
    horni = useky(m, w, y).filter(u => u.x1 - u.x0 >= w * 0.025);
    if (horni.length >= 2) { yH = y + Math.round(h * 0.02); horni = useky(m, w, yH).filter(u => u.x1 - u.x0 >= w * 0.025); if (horni.length >= 2) break; }
  }
  if (yH < 0 || horni.length < 2) return null;
  /* Dva nejpodobnější co do šířky (u sad pro tátu a syna jsou čtyři — bere se větší dvojice) */
  let par: [Sloupec, Sloupec] | null = null; let nej = Infinity;
  for (let i = 0; i < horni.length; i++) for (let j = i + 1; j < horni.length; j++) {
    const a = horni[i]; const b = horni[j];
    const sa = a.x1 - a.x0; const sb = b.x1 - b.x0;
    const skore = Math.abs(sa - sb) / Math.max(sa, sb) - (sa + sb) / w;
    if (skore < nej) { nej = skore; par = [a, b]; }
  }
  if (!par) return null;
  const [A, B] = par;
  const sA = A.x1 - A.x0 + 1; const sB = B.x1 - B.x0 + 1;
  if (Math.abs(sA - sB) / Math.max(sA, sB) > 0.25) return null;
  const sirka = (sA + sB) / 2;
  if (sirka > w * 0.3) return null;
  /*
   * Každý pásek dolů: kde končí látka. Barva sama nestačí — potisk
   * (pivní korbel, kačer) se mění víc než kůže proti látce. Proto se
   * vezme paleta látky z horní části pásku (6–40 % výšky fotky, tam je
   * jen látka) a látka končí tam, kde řádek přestane být z té palety,
   * nebo se změní šířka (kůže, klip).
   */
  const kos = (r: number, g: number, b: number) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  const konce: { x0: number; x1: number; yKonec: number; spodek: number; pruhOd: number }[] = [];
  for (const P of [A, B]) {
    const paleta = new Map<number, number>();
    const yPal = Math.round(h * 0.4);
    let x0 = P.x0; let x1 = P.x1;
    /* Úsek, který se s páskem nejvíc překrývá (ne největší — to by mohl být sousední pásek) */
    const radekPasku = (y: number) => {
      const prekryv = (u: Sloupec) => Math.min(u.x1, x1) - Math.max(u.x0, x0);
      const us = useky(m, w, y).filter(u => prekryv(u) > 0);
      return us.length ? us.reduce((a, b) => (prekryv(b) > prekryv(a) ? b : a)) : null;
    };
    for (let y = yH; y < yPal; y++) {
      const u = radekPasku(y);
      if (!u || Math.abs(u.x1 - u.x0 + 1 - sirka) > sirka * 0.14) continue;
      x0 = u.x0; x1 = u.x1;
      for (let x = Math.round(u.x0 + sirka * 0.12); x <= u.x1 - sirka * 0.12; x++) {
        const i = (y * w + x) * 4; const k = kos(f.body[i], f.body[i + 1], f.body[i + 2]);
        paleta.set(k, (paleta.get(k) ?? 0) + 1);
      }
    }
    if (paleta.size < 1) return null;
    const zPalety = (r: number, g: number, b: number) => {
      const R = r >> 3; const G = g >> 3; const B2 = b >> 3;
      for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) {
        if (R + dr < 0 || G + dg < 0 || B2 + db < 0) continue;
        const k = ((R + dr) << 10) | ((G + dg) << 5) | (B2 + db);
        if ((paleta.get(k) ?? 0) >= 3) return true;
      }
      return false;
    };
    const jeLatka = (y: number, podil = 0.7) => {
      const u = radekPasku(y);
      if (!u) return null;
      const s = u.x1 - u.x0 + 1;
      let dobre = 0; let n = 0;
      for (let x = Math.round(u.x0 + s * 0.12); x <= u.x1 - s * 0.12; x++) {
        const i = (y * w + x) * 4; n += 1;
        if (zPalety(f.body[i], f.body[i + 1], f.body[i + 2])) dobre += 1;
      }
      return { u, latka: n > 0 && dobre / n >= podil && Math.abs(s - sirka) <= sirka * 0.07 };
    };
    /* Spodek: dolů pod páskem, dokud je něco (u sad přes motýlek — ten je výš, pásek pod ním pokračuje) */
    let spodek = -1;
    for (let y = yPal; y < h; y++) {
      const r = jeLatka(y);
      if (!r) { if (spodek >= 0) break; continue; }
      spodek = y;
      if (r.latka) { x0 = r.u.x0; x1 = r.u.x1; }
    }
    if (spodek < 0) return null;
    /*
     * Konec látky se hledá zespodu: od spodku klipu nahoru, dokud nejsou
     * tři řádky látky po sobě. Shora by ho „ukončil" motýlek sady nebo
     * velký motiv potisku.
     */
    let yKonec = -1; let latek = 0;
    for (let y = spodek; y > yH; y--) {
      const r = jeLatka(y);
      latek = r && r.latka ? latek + 1 : 0;
      /* Látka aspoň na čtvrtinu šířky pásku — přechod v kovu klipu má pár řádků „jako látka“ */
      const treba = Math.max(4, Math.round(sirka * 0.25));
      if (latek >= treba) { yKonec = y + treba; break; }
    }
    if (yKonec < 0 || yKonec < h * 0.25) return null;
    /* Pruh látky nad koncovkou: nahoru, dokud je to látka (u sady jen pod motýlkem) */
    /* Jen podle šířky — potisk (korbel, třpytky) se do palety vejít nemusí; motýlek sady šířku rozbije */
    let pruhOd = yKonec; let mimo = 0;
    for (let y = yKonec - 1; y >= yH; y--) {
      const u = radekPasku(y);
      const sedi = !!u && Math.abs(u.x1 - u.x0 + 1 - sirka) <= sirka * 0.12;
      mimo = sedi ? 0 : mimo + 1;
      /* Těsně nad koncem se pásek stahuje do kroužku — tam se chvíli toleruje */
      if (mimo >= 6 && (pruhOd < yKonec || yKonec - y > sirka * 1.2)) break;
      if (!mimo) pruhOd = y;
    }
    konce.push({ x0, x1, yKonec, spodek, pruhOd });
  }
  const [k1, k2] = konce;
  const v1 = k1.spodek - k1.yKonec; const v2 = k2.spodek - k2.yKonec;
  /* Koncovka 1–4 šířky pásku vysoká, obě podobné; spodek nesmí ležet na okraji fotky */
  if (Math.max(v1, v2) < sirka * 0.6 || Math.min(v1, v2) > sirka * 7) return null;
  /* Obě koncovky jsou stejné — vezme se ta celá (ne uříznutá spodním okrajem) a s rozumnou výškou */
  /* Když se liší (pruh potisku jeden pásek „ukončil" dřív), vezme se ta s rozumnou výškou */
  const dobra = (q: typeof k1, v: number) => (q.spodek < h - 2 ? 0 : 1) + (v > sirka * 6 || v < sirka * 0.6 ? 2 : 0) - (q.yKonec - q.pruhOd) / h;
  const k = dobra(k2, v2) < dobra(k1, v1) ? k2 : k1;
  const vk = k.spodek - k.yKonec;
  if (vk > sirka * 6 || vk < sirka * 0.6) return null;
  /* Výřez v plném rozlišení: od kousku nad koncem látky po spodek */
  const s = fotka.sirka / w;
  /* Od konce látky (látka nad ním se kreslí z pruhu — jinak by byl vidět šev) */
  const nad = -1;
  const X0 = Math.max(0, Math.floor((k.x0 - sirka * 0.6) * s)); const X1 = Math.min(fotka.sirka - 1, Math.ceil((k.x1 + sirka * 0.6) * s));
  const Y0 = Math.max(0, Math.floor((k.yKonec - nad) * s)); const Y1 = Math.min(fotka.vyska - 1, Math.ceil((k.spodek + 1) * s));
  const W = X1 - X0 + 1; const H = Y1 - Y0 + 1;
  const plna = maskaPozadi(fotka);
  let mk: Uint8Array = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) mk[y * W + x] = plna[(Y0 + y) * fotka.sirka + X0 + x];
  mk = px.jenVelke(mk, W, H, 0.5);
  mk = px.zuz(mk, W, H, Math.max(1, Math.round(sirka * s / 60)));
  const koncovka = novyObraz(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const zi = ((Y0 + y) * fotka.sirka + X0 + x) * 4; const ci = (y * W + x) * 4;
    koncovka.body[ci] = fotka.body[zi]; koncovka.body[ci + 1] = fotka.body[zi + 1]; koncovka.body[ci + 2] = fotka.body[zi + 2];
    koncovka.body[ci + 3] = mk[y * W + x];
  }
  /* Pruh látky: od horní desetiny po konec látky, srovnaný na šířku pásku */
  const pY0 = Math.round(k.pruhOd * s); const pY1 = Math.round((k.yKonec - sirka * 0.3) * s);
  const pW = Math.max(8, Math.round(sirka * s * 0.92)); const pH = Math.max(8, pY1 - pY0);
  const pruh = novyObraz(pW, pH);
  for (let y = 0; y < pH; y++) {
    /* Okraje pásku v tomhle řádku (na zmenšené fotce) */
    const yy = Math.min(h - 1, Math.round((pY0 + y) / s));
    const us = useky(m, w, yy).filter(u => u.x1 >= k.x0 - sirka * 0.3 && u.x0 <= k.x1 + sirka * 0.3);
    const u = us.length ? us.reduce((a, b) => ((b.x1 - b.x0) > (a.x1 - a.x0) ? b : a)) : { x0: k.x0, x1: k.x1 };
    const a = (u.x0 + (u.x1 - u.x0) * 0.04) * s; const b = (u.x1 - (u.x1 - u.x0) * 0.04 + 1) * s;
    for (let x = 0; x < pW; x++) {
      const sx = Math.min(fotka.sirka - 1, Math.max(0, Math.round(a + (b - a) * (x + 0.5) / pW)));
      const zi = ((pY0 + y) * fotka.sirka + sx) * 4; const ci = (y * pW + x) * 4;
      pruh.body[ci] = fotka.body[zi]; pruh.body[ci + 1] = fotka.body[zi + 1]; pruh.body[ci + 2] = fotka.body[zi + 2]; pruh.body[ci + 3] = 255;
    }
  }
  const jistota = Math.max(0, 1 - Math.abs(v1 - v2) / Math.max(v1, v2) * 2 - Math.abs(sA - sB) / Math.max(sA, sB) * 2);
  return { koncovka, sirkaPasku: sirka * s, pruh, jistota };
}

/**
 * Koncovky z fotky přiložené na konce obou pásků šablony. `sirkaCm` =
 * šířka pásku výrobku; koncovka začíná na konci pásku šablony.
 */
export function polozKoncovky(tvar: Obraz, konce: { cx: number; y: number; hw: number }[], kon: KoncovkaZFotky, naCm: number, sirkaCm: number): Obraz {
  const out = novyObraz(tvar.sirka, tvar.vyska);
  const naCmKoncovky = kon.sirkaPasku / sirkaCm;
  const meritko = naCm / naCmKoncovky;
  const dw = Math.max(1, Math.round(kon.koncovka.sirka * meritko));
  const dh = Math.max(1, Math.round(kon.koncovka.vyska * meritko));
  let mensi = px.vyhladObrys(kon.koncovka, 1);
  while (mensi.sirka > dw * 2 && mensi.vyska > dh * 2) mensi = px.zmensi(mensi, 2);
  mensi = px.prevzorkuj(mensi, dw, dh);
  for (const k of konce) {
    /* Koncovka navazuje na konec látky — přesně tam, kde na fotce látka končí */
    const y0 = Math.round(k.y - 0.15 * naCm);
    const kus = px.vlozObdelnik(novyObraz(tvar.sirka, tvar.vyska), mensi, { x: Math.round(k.cx - dw / 2), y: y0, w: dw, h: dh });
    for (let i = 0; i < out.body.length; i += 4) {
      const a = kus.body[i + 3];
      if (!a) continue;
      const A = a / 255; const B = out.body[i + 3] / 255; const na = A + B * (1 - A);
      for (let c = 0; c < 3; c++) out.body[i + c] = Math.round((kus.body[i + c] * A + out.body[i + c] * B * (1 - A)) / na);
      out.body[i + 3] = Math.round(na * 255);
    }
  }
  return out;
}

/**
 * Pruh látky z fotky namapovaný podél pásků šablony ve skutečném měřítku:
 * napříč pásku přesně přes šířku, podél opakovaně (potisk se opakuje).
 * Světlo ze šablony (relativně k průměru).
 */
export function pruhemVeVyrezu(tvar: Obraz, pasy: { top: number; bot: number; x0: Int32Array; x1: Int32Array }[], pruh: Obraz, naCm: number, sirkaCm: number): Obraz {
  const out = novyObraz(tvar.sirka, tvar.vyska);
  const { sirka: W, body } = tvar;
  let svetlo = 0; let n = 0;
  for (let i = 0; i < body.length; i += 4) if (body[i + 3] > 200) { svetlo += body[i]; n += 1; }
  const prumer = n ? svetlo / n : 128;
  /* Bodů pruhu na cm (napříč je celá šířka pásku) */
  const naCmPruhu = pruh.sirka / (sirkaCm * 0.92);
  for (const p of pasy) {
    let delka = 0;
    let predchozi = -1;
    for (let y = p.top; y <= p.bot; y++) {
      if (p.x0[y] < 0) continue;
      const stred = (p.x0[y] + p.x1[y]) / 2;
      /* Délka podél pásku (šikmý pásek: přírůstek podle posunu středu) */
      delka += predchozi < 0 ? 0 : Math.hypot(1, stred - predchozi);
      predchozi = stred;
      const sy = Math.floor(((delka / naCm) * naCmPruhu) % pruh.vyska);
      for (let x = p.x0[y]; x <= p.x1[y]; x++) {
        const i = (y * W + x) * 4;
        const a = body[i + 3];
        if (!a) continue;
        const u = (x - p.x0[y] + 0.5) / Math.max(1, p.x1[y] - p.x0[y] + 1);
        const sx = Math.max(0, Math.min(pruh.sirka - 1, Math.floor(u * pruh.sirka)));
        const zi = (sy * pruh.sirka + sx) * 4;
        const sv = Math.max(0.55, Math.min(1.4, 1 + (body[i] / prumer - 1) * 1.2));
        for (let c = 0; c < 3; c++) out.body[i + c] = Math.max(0, Math.min(255, Math.round(pruh.body[zi + c] * sv)));
        out.body[i + 3] = a;
      }
    }
  }
  return out;
}
