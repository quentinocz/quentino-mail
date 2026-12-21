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
  /** Levá a pravá zvlášť, když se liší (otvírák jen na jedné) */
  koncovky: [Obraz, Obraz] | null;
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

/** Průměrná barva neprůhledných bodů v řádcích od–do (null, když tam nic není). */
function prumerBarvy(o: Obraz, od: number, doY: number): number[] | null {
  let r = 0; let g = 0; let b = 0; let n = 0;
  for (let y = Math.max(0, od); y < Math.min(o.vyska, doY); y++) for (let x = 0; x < o.sirka; x++) {
    const i = (y * o.sirka + x) * 4;
    if (o.body[i + 3] < 200) continue;
    r += o.body[i]; g += o.body[i + 1]; b += o.body[i + 2]; n += 1;
  }
  return n ? [r / n, g / n, b / n] : null;
}

/** Řádky v barvě a šířce látky nad prvním kovovým řádkem koncovky pryč (kus pásku nad kroužkem). */
export function bezLatkyNahore(o: Obraz, latka: number[], sirkaPx: number): Obraz {
  const { sirka: W, vyska: H, body } = o;
  let latkovych = 0; let prvni = -1; let prechod = 0;
  for (let y = 0; y < H * 0.6; y++) {
    let r = 0; let g = 0; let b = 0; let n = 0; let x0 = W; let x1 = -1;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (body[i + 3] < 128) continue;
      r += body[i]; g += body[i + 1]; b += body[i + 2]; n += 1;
      if (x < x0) x0 = x; x1 = x;
    }
    if (!n) continue;
    if (prvni < 0) prvni = y;
    r /= n; g /= n; b /= n;
    const odLatky = Math.abs(r - latka[0]) + Math.abs(g - latka[1]) + Math.abs(b - latka[2]);
    if (!prechod && odLatky < 45 && Math.abs(x1 - x0 + 1 - sirkaPx) <= sirkaPx * 0.15) { latkovych += 1; continue; }
    const jas = (r + g + b) / 3; const syt = Math.max(r, g, b) - Math.min(r, g, b);
    const kov = jas > 70 && syt < 40 && odLatky > 60;
    if (kov && latkovych >= sirkaPx * 0.25 && latkovych >= (y - prvni - prechod) * 0.8) {
      /* Řez kousek nad kovem — přechod (stín, okraj smyčky) patří ke koncovce */
      const rez = Math.max(prvni, y - prechod);
      const out = novyObraz(W, H - rez);
      out.body.set(body.subarray(rez * W * 4));
      return out;
    }
    /* Pár řádků přechodu mezi látkou a kovem (stín, smyčka) se toleruje */
    if (latkovych >= sirkaPx * 0.25 && prechod < sirkaPx * 0.2) { prechod += 1; continue; }
    break;
  }
  return o;
}

/** Barva pozadí — medián bodů na okraji fotky. */
function barvaKraje(f: Obraz): number[] {
  const { sirka: w, vyska: h, body } = f;
  const kraj: number[] = [];
  for (let x = 0; x < w; x += 2) kraj.push(x, (h - 1) * w + x);
  for (let y = 1; y < h - 1; y += 2) kraj.push(y * w, y * w + w - 1);
  return [0, 1, 2].map(c => kraj.map(i => body[i * 4 + c]).sort((a, b) => a - b)[kraj.length >> 1]);
}

/**
 * Najde na fotce dva pásky a jejich koncovky. `fotka` v plném rozlišení;
 * hledá se na zmenšené, vyřezává z plné.
 */
export function koncovkyZFotky(fotka: Obraz): KoncovkaZFotky | null {
  /*
   * Bílý pásek na bílém pozadí (PSKP120BL) se od pozadí liší o pár
   * odstínů — s běžnou citlivostí by „zmizel" a za konec látky se vzala
   * kůže. Zkusí se proto i jemnější, a bere se jen výsledek, který dává
   * smysl: dlouhý pruh látky, koncovka aspoň jako šířka pásku.
   */
  for (const mez of [34, 14, 8]) {
    const r = koncovkyMez(fotka, mez);
    if (r && r.pruh.vyska >= r.pruh.sirka * 0.8 && r.koncovka.vyska * 1.0 >= r.sirkaPasku * 0.9) return r;
  }
  return null;
}

function koncovkyMez(fotka: Obraz, mez: number): KoncovkaZFotky | null {
  if (fotka.sirka < 200 || fotka.vyska < 200) return null;
  const krok = Math.max(1, Math.round(Math.max(fotka.sirka, fotka.vyska) / 600));
  const f = krok > 1 ? px.zmensi(fotka, krok) : fotka;
  const { sirka: w, vyska: h } = f;
  const m = maskaPozadi(f, mez);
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
  const yPal = Math.round(h * 0.4);
  /* Úsek, který se s páskem nejvíc překrývá (ne největší — to by mohl být sousední pásek) */
  const radekU = (y: number, x0: number, x1: number) => {
    const prekryv = (u: Sloupec) => Math.min(u.x1, x1) - Math.max(u.x0, x0);
    const us = useky(m, w, y).filter(u => prekryv(u) > 0);
    return us.length ? us.reduce((a, b) => (prekryv(b) > prekryv(a) ? b : a)) : null;
  };
  /*
   * Paleta látky z horní části obou pásků (6–40 % výšky fotky). Platí jen
   * barvy, které má **každý** z pásků: u pivních kšand (PSK120PCR) začíná
   * otvírák na jednom pásku už ve čtvrtině výšky a jeho kov se jinak stal
   * „látkou" — konec látky vyšel v půlce otvíráku, bez horní hrany.
   */
  const palety = [A, B].map(P => {
    const paleta = new Map<number, number>();
    let x0 = P.x0; let x1 = P.x1;
    for (let y = yH; y < yPal; y++) {
      const u = radekU(y, x0, x1);
      if (!u || Math.abs(u.x1 - u.x0 + 1 - sirka) > sirka * 0.14) continue;
      x0 = u.x0; x1 = u.x1;
      for (let x = Math.round(u.x0 + sirka * 0.12); x <= u.x1 - sirka * 0.12; x++) {
        const i = (y * w + x) * 4; const k = kos(f.body[i], f.body[i + 1], f.body[i + 2]);
        paleta.set(k, (paleta.get(k) ?? 0) + 1);
      }
    }
    return { paleta, x0, x1 };
  });
  const maSoused = (p: Map<number, number>, k: number) => {
    const R = k >> 10; const G = (k >> 5) & 31; const B2 = k & 31;
    for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) {
      if ((p.get(((R + dr) << 10) | ((G + dg) << 5) | (B2 + db)) ?? 0) >= 3) return true;
    }
    return false;
  };
  const spolecna = new Map<number, number>();
  for (const [ja, on] of [[palety[0].paleta, palety[1].paleta], [palety[1].paleta, palety[0].paleta]]) {
    for (const [k, n] of ja) if (n >= 3 && maSoused(on, k)) spolecna.set(k, (spolecna.get(k) ?? 0) + n);
  }
  for (const [pi, P] of [A, B].entries()) {
    /* Bez společných barev (jeden pásek zakrytý) zůstává paleta vlastní */
    const paleta = spolecna.size ? spolecna : palety[pi].paleta;
    let x0 = palety[pi].x0; let x1 = palety[pi].x1;
    void P;
    const radekPasku = (y: number) => radekU(y, x0, x1);
    if (paleta.size < 1) return null;
    /*
     * Hlavní barvy látky (nejčastější přihrádky do poloviny všech bodů —
     * u pivních kšand černý podklad). Kov otvíráku se do palety vejde
     * (pěna, korbel, odlesky jsou šedé a bílé), hlavní barvu ale nemá —
     * bez ní se konec látky našel až v půlce otvíráku (Patrik, 5. 12.).
     */
    const hlavni = new Set<number>();
    {
      const vse = [...paleta.entries()].sort((a, b) => b[1] - a[1]);
      const celkem = vse.reduce((a, b) => a + b[1], 0);
      let suma = 0;
      for (const [k, n] of vse) { hlavni.add(k); suma += n; if (suma >= celkem * 0.5) break; }
    }
    const vHlavni = (r: number, g: number, b: number) => {
      const R = r >> 3; const G = g >> 3; const B2 = b >> 3;
      for (let dr = -1; dr <= 1; dr++) for (let dg = -1; dg <= 1; dg++) for (let db = -1; db <= 1; db++) {
        if (hlavni.has(((R + dr) << 10) | ((G + dg) << 5) | (B2 + db))) return true;
      }
      return false;
    };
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
      let dobre = 0; let n = 0; let zHlavni = 0;
      for (let x = Math.round(u.x0 + s * 0.12); x <= u.x1 - s * 0.12; x++) {
        const i = (y * w + x) * 4; n += 1;
        if (zPalety(f.body[i], f.body[i + 1], f.body[i + 2])) dobre += 1;
        if (vHlavni(f.body[i], f.body[i + 1], f.body[i + 2])) zHlavni += 1;
      }
      return { u, latka: n > 0 && dobre / n >= podil && zHlavni / n >= 0.2 && Math.abs(s - sirka) <= sirka * 0.07 };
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
      if (latek >= treba) {
        /*
         * Musí to být opravdu pásek: nad tím místem souvisle aspoň jedna
         * šířka pásku stejně široké látky. Kov klipu nebo smyčka poutka na
         * knoflík (PSKP120BL) se do bílé palety vejdou, ale pásek nad sebou
         * nemají — hledá se dál nahoru.
         */
        let sedi = 0; let celkem = 0;
        for (let yy = y; yy > Math.max(yH, y - sirka * 0.6); yy--) {
          const u = radekPasku(yy);
          celkem += 1;
          if (u && Math.abs(u.x1 - u.x0 + 1 - sirka) <= sirka * 0.12) sedi += 1;
        }
        if (celkem >= sirka * 0.4 && sedi >= celkem * 0.7) { yKonec = y + treba; break; }
        latek = 0;
      }
    }
    if (yKonec < 0 || yKonec < h * 0.2) return null;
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
  const s = fotka.sirka / w;
  const plna = maskaPozadi(fotka, mez);
  const barvaPozadi = barvaKraje(fotka);
  /*
   * Výřez koncovky v plném rozlišení od konce látky po spodek. Jen to, co
   * souvisle visí z konce pásku (zaplavení od horní hrany v šířce pásku) —
   * sousední koncovka (otvírák u pivních kšand) do výřezu nepatří.
   */
  const vyrizni = (q: typeof k1): Obraz => {
    const X0 = Math.max(0, Math.floor((q.x0 - sirka * 0.6) * s)); const X1 = Math.min(fotka.sirka - 1, Math.ceil((q.x1 + sirka * 0.6) * s));
    const Y0 = Math.max(0, Math.floor((q.yKonec + 1) * s)); const Y1 = Math.min(fotka.vyska - 1, Math.ceil((q.spodek + 1) * s));
    const W = X1 - X0 + 1; const H = Y1 - Y0 + 1;
    const m0 = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) m0[y * W + x] = plna[(Y0 + y) * fotka.sirka + X0 + x];
    let mk: Uint8Array = new Uint8Array(W * H);
    const fronta = new Int32Array(W * H); let hl = 0; let ko = 0;
    const sx0 = Math.round(q.x0 * s - X0 + sirka * s * 0.15); const sx1 = Math.round(q.x1 * s - X0 - sirka * s * 0.15);
    for (let x = Math.max(0, sx0); x <= Math.min(W - 1, sx1); x++) if (m0[x]) { mk[x] = 255; fronta[ko++] = x; }
    while (hl < ko) {
      const i = fronta[hl++]; const x = i % W;
      for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < (H - 1) * W ? i + W : -1]) {
        if (j < 0 || mk[j] || !m0[j]) continue;
        mk[j] = 255; fronta[ko++] = j;
      }
    }
    const plny = px.vyplnDiry(mk, W, H, W * H);
    /*
     * Díry v kovu (otvor otvíráku, štěrbina pod hranou, oko kroužku) jsou
     * na fotce bílé pozadí — na modelu skrz ně má být vidět košile, ne
     * bílá ploška. Malé světlé body (odlesk kovu) zůstanou.
     */
    const dira = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!plny[i]) continue;
      const zi = ((Y0 + y) * fotka.sirka + X0 + x) * 4;
      if (!m0[i] || Math.abs(fotka.body[zi] - barvaPozadi[0]) + Math.abs(fotka.body[zi + 1] - barvaPozadi[1]) + Math.abs(fotka.body[zi + 2] - barvaPozadi[2]) <= 9) dira[i] = 1;
    }
    const minPlocha = (sirka * s * 0.2) ** 2; const minStrana = sirka * s * 0.06;
    const videno = new Uint8Array(W * H); const fr2 = new Int32Array(W * H);
    for (let st = 0; st < W * H; st++) {
      if (!dira[st] || videno[st]) continue;
      let h2 = 0; let k2 = 0; fr2[k2++] = st; videno[st] = 1;
      let ax = W; let bx = 0; let ay = H; let by = 0;
      while (h2 < k2) {
        const i = fr2[h2++]; const x = i % W; const y = (i / W) | 0;
        if (x < ax) ax = x; if (x > bx) bx = x; if (y < ay) ay = y; if (y > by) by = y;
        for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i >= W ? i - W : -1, i < (H - 1) * W ? i + W : -1]) {
          if (j < 0 || videno[j] || !dira[j]) continue;
          videno[j] = 1; fr2[k2++] = j;
        }
      }
      const otvor = k2 >= minPlocha && bx - ax >= minStrana && by - ay >= minStrana;
      for (let q = 0; q < k2; q++) plny[fr2[q]] = otvor ? 0 : 255;
    }
    mk = px.zuz(plny, W, H, Math.max(1, Math.round(sirka * s / 60)));
    const o = novyObraz(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const zi = ((Y0 + y) * fotka.sirka + X0 + x) * 4; const ci = (y * W + x) * 4;
      o.body[ci] = fotka.body[zi]; o.body[ci + 1] = fotka.body[zi + 1]; o.body[ci + 2] = fotka.body[zi + 2];
      o.body[ci + 3] = mk[y * W + x];
    }
    return o;
  };
  const koncovka = vyrizni(k);
  /*
   * Koncovka širší než pásek a půl není koncovka — konec látky se našel
   * nad motýlkem sady, který leží přes oba pásky (LXS120V97). Otvírák
   * i kožené poutko jsou zhruba jako pásek.
   */
  const nejsirsiRadek = (o: Obraz) => {
    let nej = 0;
    for (let y = 0; y < o.vyska; y++) {
      let a = -1; let b = -1;
      for (let x = 0; x < o.sirka; x++) if (o.body[(y * o.sirka + x) * 4 + 3] > 128) { if (a < 0) a = x; b = x; }
      if (a >= 0 && b - a + 1 > nej) nej = b - a + 1;
    }
    return nej;
  };
  if (nejsirsiRadek(koncovka) > sirka * s * 1.7) return null;
  /* Levá a pravá zvlášť, když jsou obě v pořádku — pivní kšandy mají na jedné otvírák */
  /* Klip uříznutý spodním okrajem o pár bodů nevadí (PSK120PCR2 — otvírák by se jinak ztratil) */
  const vPoradku = (q: typeof k1, v: number) => q.spodek < h - 2 + Math.round(sirka * 0.05) && v >= sirka * 0.6 && v <= sirka * 6;
  let koncovky: [Obraz, Obraz] | null = vPoradku(k1, v1) && vPoradku(k2, v2) ? [vyrizni(k1), vyrizni(k2)] : null;
  /* Pruh látky: od horní desetiny po konec látky, srovnaný na šířku pásku */
  /* Konec pruhu: první řádek odshora, kde se pásek zužuje (smyčka do kroužku) */
  let pruhDo = k.yKonec;
  for (let y = k.pruhOd; y < k.yKonec; y++) {
    const us = useky(m, w, y).filter(u => Math.min(u.x1, k.x1) - Math.max(u.x0, k.x0) > 0);
    const u = us.length ? us.reduce((a, b) => ((b.x1 - b.x0) > (a.x1 - a.x0) ? b : a)) : null;
    if (!u || Math.abs(u.x1 - u.x0 + 1 - sirka) > sirka * 0.06) { pruhDo = y; break; }
  }
  const pY0 = Math.round(k.pruhOd * s); const pY1 = Math.round((pruhDo - 2) * s);
  const pW = Math.max(8, Math.round(sirka * s * 0.92)); const pH = Math.max(8, pY1 - pY0);
  const pruh = novyObraz(pW, pH);
  for (let y = 0; y < pH; y++) {
    /* Okraje pásku v tomhle řádku (na zmenšené fotce) */
    const yy = Math.min(h - 1, Math.round((pY0 + y) / s));
    /* Úsek, který se s páskem nejvíc překrývá — ne nejširší: vedle je otvírák a z pruhu byla jeho horní hrana */
    const prekryv = (u: Sloupec) => Math.min(u.x1, k.x1) - Math.max(u.x0, k.x0);
    const us = useky(m, w, yy).filter(u => prekryv(u) > 0);
    const u0 = us.length ? us.reduce((a, b) => (prekryv(b) > prekryv(a) ? b : a)) : null;
    const u = u0 && Math.abs(u0.x1 - u0.x0 + 1 - sirka) <= sirka * 0.15 ? u0 : { x0: k.x0, x1: k.x1 };
    const a = (u.x0 + (u.x1 - u.x0) * 0.04) * s; const b = (u.x1 - (u.x1 - u.x0) * 0.04 + 1) * s;
    for (let x = 0; x < pW; x++) {
      const sx = Math.min(fotka.sirka - 1, Math.max(0, Math.round(a + (b - a) * (x + 0.5) / pW)));
      const zi = ((pY0 + y) * fotka.sirka + sx) * 4; const ci = (y * pW + x) * 4;
      pruh.body[ci] = fotka.body[zi]; pruh.body[ci + 1] = fotka.body[zi + 1]; pruh.body[ci + 2] = fotka.body[zi + 2]; pruh.body[ci + 3] = 255;
    }
  }
  const jistota = Math.max(0, 1 - Math.abs(v1 - v2) / Math.max(v1, v2) * 2 - Math.abs(sA - sB) / Math.max(sA, sB) * 2);
  /*
   * Kus pásku nad kroužkem (konec látky se našel moc vysoko — sady táta
   * a syn, PST120M11): řádky v barvě látky a šířce pásku nad prvním
   * kovovým řádkem pryč.
   */
  const latkaBarva = prumerBarvy(pruh, 0, pruh.vyska);
  let jedna = latkaBarva ? bezLatkyNahore(koncovka, latkaBarva, sirka * s) : koncovka;
  if (koncovky && latkaBarva) koncovky = [bezLatkyNahore(koncovky[0], latkaBarva, sirka * s), bezLatkyNahore(koncovky[1], latkaBarva, sirka * s)];
  if (koncovky && Math.abs(v1 - v2) > Math.max(v1, v2) * 0.25) {
    /*
     * Jedna výrazně delší: buď je na ní něco jiného (otvírák), nebo se
     * u ní konec látky našel moc vysoko a nahoře je kus pásku (PST120M12,
     * sady táta a syn). To druhé se pozná podle barvy horního okraje —
     * je jako látka. Pak se vezme kratší na obě strany.
     */
    const delsi = v1 > v2 ? 0 : 1;
    const o = koncovky[delsi];
    const horni = prumerBarvy(o, 0, Math.round(sirka * s * 0.4));
    if (!latkaBarva) return { koncovka: jedna, koncovky, sirkaPasku: sirka * s, pruh, jistota };
    if (horni && latkaBarva && Math.abs(horni[0] - latkaBarva[0]) + Math.abs(horni[1] - latkaBarva[1]) + Math.abs(horni[2] - latkaBarva[2]) < 45) {
      jedna = koncovky[1 - delsi];
      koncovky = null;
    }
  }
  return { koncovka: jedna, koncovky, sirkaPasku: sirka * s, pruh, jistota };
}

/**
 * Koncovky z fotky přiložené na konce obou pásků šablony. `sirkaCm` =
 * šířka pásku výrobku; koncovka začíná na konci pásku šablony.
 */
/**
 * Koncovka otočená po pásku: střed její horní hrany na (ax, ay), svislá
 * osa ve směru pásku (`sklon` = posun na řádek dolů). Bilineárně, s
 * předem vynásobenou průhledností (bez tmavých okrajů).
 */
function otocenaKoncovka(W: number, H: number, kus: Obraz, ax: number, ay: number, sklon: number): Obraz {
  const out = novyObraz(W, H);
  const fi = -Math.atan(sklon); const c = Math.cos(fi); const s = Math.sin(fi);
  const sw = kus.sirka; const sh = kus.vyska;
  const rohy = [[-sw / 2, 0], [sw / 2, 0], [-sw / 2, sh], [sw / 2, sh]].map(([dx, dy]) => [ax + dx * c - dy * s, ay + dx * s + dy * c]);
  const xa = Math.max(0, Math.floor(Math.min(...rohy.map(r => r[0])) - 1)); const xb = Math.min(W - 1, Math.ceil(Math.max(...rohy.map(r => r[0])) + 1));
  const ya = Math.max(0, Math.floor(Math.min(...rohy.map(r => r[1])) - 1)); const yb = Math.min(H - 1, Math.ceil(Math.max(...rohy.map(r => r[1])) + 1));
  const b = kus.body;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const dx = x + 0.5 - ax; const dy = y + 0.5 - ay;
    const u = c * dx + s * dy + sw / 2 - 0.5; const v = -s * dx + c * dy - 0.5;
    const ix = Math.floor(u); const iy = Math.floor(v);
    if (ix < -1 || iy < -1 || ix >= sw || iy >= sh) continue;
    const tx = u - ix; const ty = v - iy;
    let a = 0; let r = 0; let g = 0; let bl = 0;
    for (const [ox, oy, w] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]]) {
      const xx = ix + ox; const yy = iy + oy;
      if (xx < 0 || yy < 0 || xx >= sw || yy >= sh || w <= 0) continue;
      const j = (yy * sw + xx) * 4; const aw = (b[j + 3] / 255) * w;
      a += aw; r += b[j] * aw; g += b[j + 1] * aw; bl += b[j + 2] * aw;
    }
    if (a <= 0.004) continue;
    const i = (y * W + x) * 4;
    out.body[i] = Math.round(r / a); out.body[i + 1] = Math.round(g / a); out.body[i + 2] = Math.round(bl / a); out.body[i + 3] = Math.round(Math.min(1, a) * 255);
  }
  return out;
}

export function polozKoncovky(tvar: Obraz, konce: { cx: number; y: number; hw: number; sklon?: number }[], kon: KoncovkaZFotky, naCm: number, sirkaCm: number): { obraz: Obraz; horni: { cx: number; y: number; hw: number; sklon?: number }[] } {
  const out = novyObraz(tvar.sirka, tvar.vyska);
  const horni: { cx: number; y: number; hw: number; sklon?: number }[] = [];
  const naCmKoncovky = kon.sirkaPasku / sirkaCm;
  const meritko = naCm / naCmKoncovky;
  const zmensena = (o: Obraz) => {
    const dw = Math.max(1, Math.round(o.sirka * meritko)); const dh = Math.max(1, Math.round(o.vyska * meritko));
    let mensi = px.vyhladObrys(o, 1);
    while (mensi.sirka > dw * 2 && mensi.vyska > dh * 2) mensi = px.zmensi(mensi, 2);
    return px.prevzorkuj(mensi, dw, dh);
  };
  const serazene = [...konce].sort((a, b) => a.cx - b.cx);
  const obe = kon.koncovky ? kon.koncovky.map(zmensena) : null;
  const jedna = obe ? null : zmensena(kon.koncovka);
  serazene.forEach((k, i) => {
    const mensi = obe ? obe[Math.min(i, 1)] : jedna!;
    const dw = mensi.sirka; const dh = mensi.vyska;
    /*
     * Patrik (5. 12.): spona s otvírákem „stále trochu nepřesná", kožená
     * poutka na knoflíky „špatně". Koncovka se dřív lepila pod konec
     * pásku šablony — dlouhá (kůže + klip, 8–10 cm) pak trčela hluboko
     * do kalhot a výřez ji uřízl. Teď ji drží kalhoty: spodek (čelist
     * klipu, smyčka na knoflík) je tam, kde šablona kreslila čelist —
     * 1,3 cm pod horní hranou kalhot —, a pásek nad ní končí, kde začíná.
     */
    const doCelisti = ((0.92 * sirkaCm + 0.1) * 1.05 + 0.55 - 0.45) * naCm;
    /* Krátká koncovka (jen klip) navazuje na konec pásku — mezera by byla vidět */
    const y0 = Math.round(Math.min(k.y + doCelisti - dh, k.y - 0.15 * naCm));
    /*
     * Šikmý pásek (kojenec, Patrik 20. 12.: „u kojence jsou rozbité klipy
     * u kšand"): spona visela svisle pod koncem pásku šablony, takže byla
     * o kus vedle pásku a nakřivo. Teď sedí na středu pásku v místě, kde
     * začíná, a je otočená po pásku.
     */
    const sklon = k.sklon ?? 0;
    const cx = k.cx + sklon * (y0 - k.y);
    horni.push({ cx, y: y0, hw: Math.max(k.hw, dw / 2), sklon });
    const kus = Math.abs(sklon) < 0.02
      ? px.vlozObdelnik(novyObraz(tvar.sirka, tvar.vyska), mensi, { x: Math.round(cx - dw / 2), y: y0, w: dw, h: dh })
      : otocenaKoncovka(tvar.sirka, tvar.vyska, mensi, cx, y0, sklon);
    for (let j = 0; j < out.body.length; j += 4) {
      const a = kus.body[j + 3];
      if (!a) continue;
      const A = a / 255; const B = out.body[j + 3] / 255; const na = A + B * (1 - A);
      for (let c = 0; c < 3; c++) out.body[j + c] = Math.round((kus.body[j + c] * A + out.body[j + c] * B * (1 - A)) / na);
      out.body[j + 3] = Math.round(na * 255);
    }
  });
  return { obraz: out, horni };
}

/** Látka pásku pod horní hranou koncovky pryč — koncovka (kůže, klip) je užší a pásek by kolem ní prosvítal. */
export function bezLatkyPodKoncovkou(latka: Obraz, horni: { cx: number; y: number; hw: number; sklon?: number }[], naCm: number): void {
  const { sirka: W, vyska: H, body } = latka;
  for (const k of horni) {
    const od = Math.max(0, Math.round(k.y + 0.35 * naCm));
    for (let y = od; y < H; y++) {
      /* Po pásku — u šikmého pásku jde střed s ním */
      const cx = k.cx + (k.sklon ?? 0) * (y - k.y);
      for (let x = Math.max(0, Math.floor(cx - k.hw * 1.3)); x <= Math.min(W - 1, Math.ceil(cx + k.hw * 1.3)); x++) body[(y * W + x) * 4 + 3] = 0;
    }
  }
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
  /*
   * Proužky podél pásku (PSSK120PTH2, 7. 12.): pruh opakovaný dokola dělal
   * na každém navázání schod — proužky nejsou na fotce úplně svisle. Když
   * se látka podél pásku skoro nemění, opakuje se tam a zpátky (zrcadlově)
   * a navázání je plynulé. Motivy (kachničky) se dál opakují normálně.
   */
  let podel = 0; let napric = 0;
  for (let y = 0; y + 1 < pruh.vyska; y++) for (let x = 0; x + 1 < pruh.sirka; x++) {
    const i = (y * pruh.sirka + x) * 4;
    podel += Math.abs(pruh.body[i] - pruh.body[i + pruh.sirka * 4]) + Math.abs(pruh.body[i + 1] - pruh.body[i + 1 + pruh.sirka * 4]);
    napric += Math.abs(pruh.body[i] - pruh.body[i + 4]) + Math.abs(pruh.body[i + 1] - pruh.body[i + 5]);
  }
  const zrcadlit = napric > 0 && podel < napric * 0.45;
  /*
   * Proužky podél pásku narovnat (PSSK120PTH2, 21. 12.: „kšandy s jemnými
   * proužky to nějak zkresluje"): na fotce proužky kousek ujíždějí do
   * strany a po zrcadlení z nich byla klikatice. Každý řádek se posune
   * tak, aby proužky ležely jako v prostředním řádku.
   */
  if (zrcadlit && pruh.vyska > 4 && pruh.sirka > 8) pruh = narovnejProuzky(pruh);
  /*
   * Světlo podél pruhu vyrovnat (Patrik, 21. 12.: starorůžové kšandy
   * TASKM14 „kostrbaté", jemné proužky PSSK120PTH2 „zkresluje"): pruh
   * z fotky je na jednom konci světlejší než na druhém a při opakování
   * z toho byly vodorovné pásy po každých pár centimetrech. Jas řádků
   * (rozmazaný, ať zůstanou proužky i vazba) se srovná na průměr.
   */
  const jasRadku = new Float32Array(pruh.vyska);
  let jasCelkem = 0;
  for (let y = 0; y < pruh.vyska; y++) {
    let s = 0;
    for (let x = 0; x < pruh.sirka; x++) { const i = (y * pruh.sirka + x) * 4; s += 0.3 * pruh.body[i] + 0.59 * pruh.body[i + 1] + 0.11 * pruh.body[i + 2]; }
    jasRadku[y] = s / Math.max(1, pruh.sirka) + 1;
    jasCelkem += jasRadku[y];
  }
  const jasPrumer = jasCelkem / Math.max(1, pruh.vyska);
  const okno = Math.max(2, Math.round(pruh.vyska / 6));
  const opravaRadku = new Float32Array(pruh.vyska);
  for (let y = 0; y < pruh.vyska; y++) {
    let s = 0; let k = 0;
    for (let d = -okno; d <= okno; d++) {
      const yy = y + d;
      if (yy < 0 || yy >= pruh.vyska) continue;
      s += jasRadku[yy]; k += 1;
    }
    opravaRadku[y] = Math.max(0.75, Math.min(1.33, jasPrumer / (s / k)));
  }
  const radekPruhu = (d: number) => {
    const n = Math.floor(d);
    if (!zrcadlit) return n % pruh.vyska;
    const m = n % (2 * pruh.vyska);
    return m < pruh.vyska ? m : 2 * pruh.vyska - 1 - m;
  };
  for (const p of pasy) {
    let delka = 0;
    let predchozi = -1;
    for (let y = p.top; y <= p.bot; y++) {
      if (p.x0[y] < 0) continue;
      const stred = (p.x0[y] + p.x1[y]) / 2;
      /* Délka podél pásku (šikmý pásek: přírůstek podle posunu středu) */
      delka += predchozi < 0 ? 0 : Math.hypot(1, stred - predchozi);
      predchozi = stred;
      const sy = radekPruhu((delka / naCm) * naCmPruhu);
      /*
       * I vyhlazený okraj šablony (pár bodů za hranicí pásku) — dřív zůstal
       * průhledný a hrana pásku byla schodovitá (TASKM14: „kostrbaté").
       */
      for (let x = Math.max(0, p.x0[y] - 3); x <= Math.min(W - 1, p.x1[y] + 3); x++) {
        const i = (y * W + x) * 4;
        const a = body[i + 3];
        if (!a || out.body[i + 3]) continue;
        const u = Math.max(0, Math.min(0.999, (x - p.x0[y] + 0.5) / Math.max(1, p.x1[y] - p.x0[y] + 1)));
        const sx = Math.max(0, Math.min(pruh.sirka - 1, Math.floor(u * pruh.sirka)));
        const zi = (sy * pruh.sirka + sx) * 4;
        const sv = Math.max(0.55, Math.min(1.4, 1 + (body[i] / prumer - 1) * 1.2)) * opravaRadku[sy];
        for (let c = 0; c < 3; c++) out.body[i + c] = Math.max(0, Math.min(255, Math.round(pruh.body[zi + c] * sv)));
        out.body[i + 3] = a;
      }
    }
  }
  return out;
}

/** Řádky pruhu posunuté do strany tak, aby proužky šly rovně (podle prostředního řádku). */
export function narovnejProuzky(p: Obraz): Obraz {
  const { sirka: W, vyska: H, body } = p;
  const jas = (y: number) => {
    const r = new Float32Array(W);
    for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; r[x] = 0.3 * body[i] + 0.59 * body[i + 1] + 0.11 * body[i + 2]; }
    return r;
  };
  /* Vzor: průměr pár prostředních řádků (jeden řádek je zrnitý) */
  const stred = Math.floor(H / 2);
  const vzor = new Float32Array(W);
  let k = 0;
  for (let y = Math.max(0, stred - 2); y <= Math.min(H - 1, stred + 2); y++) { const r = jas(y); for (let x = 0; x < W; x++) vzor[x] += r[x]; k += 1; }
  for (let x = 0; x < W; x++) vzor[x] /= k;
  const max = Math.max(1, Math.round(W * 0.12));
  const posuny = new Int32Array(H);
  for (let y = 0; y < H; y++) {
    const r = jas(y);
    let nej = 0; let nejChyba = Infinity;
    for (let d = -max; d <= max; d++) {
      let chyba = 0; let n = 0;
      for (let x = max; x < W - max; x++) { const e = r[x + d] - vzor[x]; chyba += e * e; n += 1; }
      chyba /= Math.max(1, n);
      if (chyba < nejChyba - 1e-6 || (Math.abs(chyba - nejChyba) < 1e-6 && Math.abs(d) < Math.abs(nej))) { nejChyba = chyba; nej = d; }
    }
    posuny[y] = nej;
  }
  /* Posuny vyhladit — šum v jednom řádku by udělal zub */
  const hladke = new Int32Array(H);
  for (let y = 0; y < H; y++) {
    const okno: number[] = [];
    for (let d = -2; d <= 2; d++) if (y + d >= 0 && y + d < H) okno.push(posuny[y + d]);
    okno.sort((a, b) => a - b);
    hladke[y] = okno[okno.length >> 1];
  }
  const out = novyObraz(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = Math.max(0, Math.min(W - 1, x + hladke[y]));
    const i = (y * W + x) * 4; const j = (y * W + sx) * 4;
    out.body[i] = body[j]; out.body[i + 1] = body[j + 1]; out.body[i + 2] = body[j + 2]; out.body[i + 3] = body[j + 3];
  }
  return out;
}

/**
 * Pruh bez okrajových řádků, které látka nejsou (světlá linka pozadí nebo
 * kovu nahoře či dole — při opakování pruhu dělala bílé příčky).
 */
export function orizniPruh(p: Obraz): Obraz {
  const { sirka: W, vyska: H, body } = p;
  const radky: number[][] = [];
  for (let y = 0; y < H; y++) {
    let r = 0; let g = 0; let b = 0; let svetlych = 0; let beh = 0; let nejBeh = 0;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4; r += body[i]; g += body[i + 1]; b += body[i + 2];
      const mx = Math.max(body[i], body[i + 1], body[i + 2]); const mn = Math.min(body[i], body[i + 1], body[i + 2]);
      const sv = mn > 200 && mx - mn < 25;
      if (sv) svetlych += 1;
      beh = sv ? beh + 1 : 0; if (beh > nejBeh) nejBeh = beh;
    }
    radky.push([r / W, g / W, b / W, svetlych / W, nejBeh / W]);
  }
  const svetlaLatka = radky.map(v => v[3]).sort((a, c) => a - c)[H >> 1] > 0.3;
  if (svetlaLatka) return p;
  /* Nejdelší souvislý úsek řádků bez světlé linky (okraj pásku přes kroužek, kov, pozadí) */
  /* Linka přes pás: souvislý světlý úsek přes polovinu šířky (bílá pěna na potisku je kratší) */
  const spatny = (y: number) => radky[y][4] > 0.5;
  let od = 0; let doY = -1; let start = -1;
  for (let y = 0; y <= H; y++) {
    if (y < H && !spatny(y)) { if (start < 0) start = y; continue; }
    if (start >= 0 && y - 1 - start > doY - od) { od = start; doY = y - 1; }
    start = -1;
  }
  /* Kousek od kraje úseku pryč (stín u linky) */
  const okraj = Math.round(W * 0.04);
  if (doY - od > 4 * okraj) { od += okraj; doY -= okraj; }
  if (doY - od < W * 0.8) return p;
  const out = novyObraz(W, doY - od + 1);
  out.body.set(body.subarray(od * W * 4, (doY + 1) * W * 4));
  return out;
}
