import {
  ZkVrstva, ZK_BARVY, ZK_KSANDY_DIL, ZK_PORADI, ZK_TELA, ZK_VEKY, ZK_VLASY, ZK_VRSTVY,
  vychoziVzhled
} from '../../shared/zkusebna';
import { ZkExtra, ZkProdukt } from '../../shared/zkusebna';
import * as store from './store';
import { extraProKabinu, proKabinu, souvisejiciZFeedu } from './produkty';
import { kotvyPostavy, orezKapesnickuBody } from './sablony';
import { doKabiny } from './vykresleni';

/** Body pro kabinu — zaokrouhlené, ať seznam zbytečně nebobtná. */
function kotvyProKabinu(postavaId: string) {
  try {
    const mereni = kotvyPostavy(postavaId);
    if (!mereni) return undefined;
    const k = mereni.kotvy;
    const r = (v: number) => Math.round(v);
    return {
      pas: r(k.pas),
      kravata: [r(k.limec.x), r(k.limec.y + 2.5 * k.naCm)] as [number, number],
      ksandy: [
        r(k.ramenoL.x + (k.sponaL.x - k.ramenoL.x) * 0.4),
        r(k.ramenoL.y + (k.sponaL.y - k.ramenoL.y) * 0.4)
      ] as [number, number],
      /* Kapsa mimo hrudník (nad límcem, pod pasem) je chyba měření — kabina si ji pak odhadne */
      ...(k.kapsa.y > k.limec.y && k.kapsa.y < k.pas
        ? { kapesnicek: [r(k.kapsa.x), r(k.kapsa.y - 1.2 * k.naCm)] as [number, number] } : {}),
      /* Čára ořezu kapesníčku (pod klopou): kapesníček zůstává vlevo od směru čáry */
      ...(() => { const o = orezKapesnickuBody(postavaId, mereni.postava.sirka, mereni.postava.vyska); return o ? { orez: o } : {}; })()
    };
  } catch {
    return undefined;
  }
}

/**
 * Seznam, který si skript na e-shopu stáhne.
 *
 * ## Proč je v něm i číselník
 *
 * Skript by si mohl pořadí vrstev, názvy variant a nabídku barev nést
 * v sobě. Jenže pak by každá změna — přibylá varianta kravaty, jiná
 * nabídka barev — znamenala **znovu vložit skript do šablony e-shopu**.
 * Takhle se mění jen tenhle soubor a skript v šabloně zůstává, jak je.
 *
 * ## Proč se neposílá všechno
 *
 * Posílají se jen hotové vrstvy a produkty skladem. Vrstva, která se
 * nepovedla, by v kabině chyběla v půlce obleku; produkt, který došel,
 * je zklamání na jedno kliknutí.
 */
export interface Kabina {
  verze: number;
  kdy: string;
  postavy: {
    id: string; vek: string; telo: string; vyskaCm: number;
    sirka: number; vyska: number; temeno: number; podrazka: number;
    /**
     * Změřené body na postavě v bodech plátna: kam patří bod „přidat"
     * u každého doplňku a kde je pas. Podle pasu se model ořízne — ukazuje
     * se po stehna, ne celý (boty neprodáváme).
     */
    kotvy?: { pas: number; kravata: [number, number]; ksandy: [number, number]; kapesnicek?: [number, number]; orez?: [number, number, number, number] };
  }[];
  vrstvy: {
    postava: string; typ: string; varianta: string; url: string;
    /**
     * Kov kšand (spony, posuvky) jako zvláštní obrázek, který se nebarví.
     * Patrik (23. 11.): „ty spony vypadají divně" — byly obarvené látkou.
     */
    kov?: string;
    /** Obdélník vrstvy [x, y, š, v] — kapesníček na něj natáhne roh z fotky. */
    okraje?: [number, number, number, number];
  }[];
  produkty: ReturnType<typeof proKabinu>;
  /** Doplňky mimo model (manžetové knoflíčky, stuhy, ozdoby do klopy, ponožky) */
  extra?: ZkExtra[];
  /** Svatební kolekce e-shopu — produkty a doplňky na ně ukazují indexem (`ko`) */
  kolekce?: string[];
  /** Adresa seznamu fotek produktů (kód → adresy) — kabina si ho stáhne, až zákazník otevře detail */
  fotky?: string;
  katalog: {
    poradi: string[];
    vrstvy: {
      typ: string; nazev: string; popis: string;
      barvitelna: boolean; nepovinna: boolean; zbozi: boolean;
      varianty: { id: string; nazev: string }[];
      /** Citlivé místo na modelu — díl šířky a výšky. */
      bod?: { x: number; y: number };
      pobidka?: string;
    }[];
    barvy: { id: string; nazev: string; hex: string }[];
    vlasy: { id: string; nazev: string; hex: string }[];
    veky: {
      id: string; nazev: string; popis: string;
      vyska: [number, number];
      /** Kolik je takovému modelu let — kabina z toho radí velikost. */
      roky: [number, number];
    }[];
    tela: { id: string; nazev: string; popis: string }[];
    vychozi: ReturnType<typeof vychoziVzhled>;
  };
  /**
   * Co se dá změnit bez zasahování do šablony e-shopu.
   *
   * Všechno, co by jinak bylo zadrátované ve skriptu v šabloně: odkazy
   * na kategorie pro pobídky, poměr pro radu s délkou kšand, kontakt.
   * Jednou vložený skript v šabloně se tak nemusí vkládat znovu — a to
   * je v e-shopu, kde je vložení ruční práce v administraci, rozdíl
   * mezi „to se opraví" a „to se opraví někdy".
   */
  nastaveni: {
    /** Odkaz na kategorii pro každý typ zboží a jazykovou verzi. */
    kategorie: Record<string, Record<string, string>>;
    /** Jakou část výšky člověka měří kšandy — pro radu s velikostí. */
    ksandyDil: number;
    kontakt: { text: string; telefon: string; mail: string };
    /** Sleva za víc kusů, doprava zdarma a vzhled e-mailem (prodej.ts). */
    prodej?: KabinaProdejWeb;
  };
}

export interface KabinaProdejWeb {
  stupne: { kusu: number; sleva: Record<string, string>; kod: Record<string, string> }[];
  doprava: Record<string, number>;
  email?: { url: string; klic: string; tabulka: string; odhlaseni: string; souhlas: Record<string, string>; pobidka: Record<string, string>; podminky?: Record<string, string>;
    podminkyText?: Record<string, string>; souhlasPovinny?: boolean; souhlasChyba?: Record<string, string>; };
}

export interface KabinaNastaveni {
  kategorie?: Record<string, Record<string, string>>;
  ksandyDil?: number;
  kontakt?: { text: string; telefon: string; mail: string };
  prodej?: KabinaProdejWeb;
  /**
   * Přepsání adres produktů — jen pro náhled v aplikaci.
   *
   * V náhledu zastupuje e-shop stránka, kterou vydává aplikace sama, a
   * kabina produkt poznává podle cesty v adrese. Bez přepsání by
   * ukazovala na quentino.cz a v náhledu by se nedalo proklikat nic.
   */
  url?: (p: ZkProdukt) => string;
  /**
   * Adresa vzorku látky místo jeho obsahu.
   *
   * Vzorek je kousek fotky produktu a v seznamu je jako text — u čtyř
   * set produktů z toho jsou **dva megabajty**, které si stáhne každý,
   * kdo kabinu otevře, a potřebuje z nich jeden. Když se vzorky vystaví
   * jako soubory, stáhne se jen ten, co je zrovna na modelu.
   *
   * `klic` je kód produktu, u dalšího kusu sady `kód~pořadí` — sada
   * kšandy s motýlkem má vzorek pro každý kus zvlášť.
   */
  vzorek?: (vzorek: string, klic: string) => string;
  /**
   * Adresa produktu vykresleného na modelu (soubor → adresa). Bez ní se
   * vykreslení do seznamu nedává — kabina zůstane u šablony se vzorkem.
   */
  vykresleni?: (soubor: string, klic: string) => string;
}

/**
 * Postaví seznam pro kabinu.
 *
 * `adresa` říká, kde vrstva leží — na e-shopu je to veřejná adresa
 * z úložiště, v náhledu v aplikaci vlastní adresa, kterou obsluhuje
 * hlavní proces. Je to jediný rozdíl mezi náhledem a ostrým provozem,
 * takže se v aplikaci opravdu zkouší tentýž skript.
 */
export function kabina(
  adresa: (v: ZkVrstva, kov?: boolean) => string,
  produktu = 400,
  nastaveni: KabinaNastaveni = {}
): Kabina {
  const hotove = store.vrstvy().filter(one => one.stav === 'hotovo' || one.stav === 'schvaleno');
  const maPostavu = new Set(
    hotove.filter(one => one.typ === 'postava').map(one => one.postava)
  );
  const vykreslene = nastaveni.vykresleni ? doKabiny() : new Map();
  const data: Kabina = {
    verze: 1,
    kdy: new Date().toISOString(),
    postavy: store.postavy()
      .filter(one => one.hotovo && maPostavu.has(one.id))
      .map(one => ({
        id: one.id, vek: one.vek, telo: one.telo, vyskaCm: one.vyskaCm,
        sirka: one.sirka, vyska: one.vyska, temeno: one.temeno, podrazka: one.podrazka,
        kotvy: kotvyProKabinu(one.id)
      })),
    vrstvy: hotove
      .filter(one => maPostavu.has(one.postava))
      /* Jen to, co kabina zná — pásek nebo zrušená varianta z dřívějška se neposílá */
      .filter(one => ZK_VRSTVY.some(def => def.typ === one.typ && def.varianty.some(v => v.id === one.varianta)))
      .map(one => ({
        postava: one.postava, typ: one.typ, varianta: one.varianta, url: adresa(one),
        kov: one.kov ? adresa(one, true) || undefined : undefined,
        okraje: one.typ === 'kapesnicek' && one.okraje?.w
          ? [one.okraje.x, one.okraje.y, one.okraje.w, one.okraje.h] as [number, number, number, number]
          : undefined
      }))
      .filter(one => !!one.url),
    produkty: proKabinu(produktu).map(p => {
      /* Vykreslení na modelu — jen to, co je pro dnešní variantu (šířku) a postavu, která je v seznamu */
      if (nastaveni.vykresleni) {
        const moje = vykreslene.get(p.kod) ?? [];
        /* Set pro tátu a syna má na dítěti dětskou variantu (menší motýlek) — platí obě */
        const dv = p.dvojice;
        const proKus = (cast: number, varianta: string) => {
          const out: Record<string, [string, number, number, number, number]> = {};
          const smi = new Set([varianta]);
          if (dv) for (const h of [dv.dospely, dv.dite]) smi.add(cast < 0 ? h.varianta : h.casti[cast]?.varianta ?? varianta);
          for (const v of moje) {
            if (v.cast !== cast || !smi.has(v.varianta) || !maPostavu.has(v.postava)) continue;
            const url = nastaveni.vykresleni!(v.soubor, `${v.postava}/${p.kod}${cast >= 0 ? `~${cast}` : ''}`);
            if (url) out[v.postava] = [url, v.x, v.y, v.w, v.h];
          }
          return Object.keys(out).length ? out : undefined;
        };
        p = {
          ...p,
          vykresleni: proKus(-1, p.varianta),
          casti: p.casti?.map((c, i) => ({ ...c, vykresleni: proKus(i, c.varianta) }))
        };
      }
      if (!nastaveni.url && !nastaveni.vzorek) return p;
      return {
        ...p,
        url: nastaveni.url ? nastaveni.url(p) : p.url,
        /* V náhledu se adresy přepisují na vlastní, takže cizí jazykové
           verze by vedly na quentino.cz — tam se proklikat nedá */
        trhy: nastaveni.url ? undefined : p.trhy,
        vzorek: nastaveni.vzorek && p.vzorek ? nastaveni.vzorek(p.vzorek, p.kod) : p.vzorek,
        casti: p.casti?.map((c, i) => ({
          ...c,
          vzorek: nastaveni.vzorek && c.vzorek ? nastaveni.vzorek(c.vzorek, `${p.kod}~${i}`) : c.vzorek
        })),
        dvojice: p.dvojice && nastaveni.vzorek ? (() => {
          const v = nastaveni.vzorek!;
          const pul = (h: NonNullable<typeof p.dvojice>['dospely']) => ({
            ...h,
            vzorek: h.vzorek ? v(h.vzorek, h.kod) : '',
            casti: h.casti.map((c, i) => ({ ...c, vzorek: c.vzorek ? v(c.vzorek, `${h.kod}~${i}`) : '' }))
          });
          return { dospely: pul(p.dvojice.dospely), dite: pul(p.dvojice.dite) };
        })() : p.dvojice
      };
    }),
    katalog: {
      poradi: [...ZK_PORADI],
      vrstvy: ZK_VRSTVY.map(one => ({
        typ: one.typ, nazev: one.nazev, popis: one.popis,
        barvitelna: one.barvitelna, nepovinna: one.nepovinna, zbozi: one.zbozi,
        varianty: one.varianty,
        bod: one.bod,
        pobidka: one.pobidka
      })),
      barvy: ZK_BARVY,
      vlasy: ZK_VLASY,
      veky: (Object.keys(ZK_VEKY) as (keyof typeof ZK_VEKY)[]).map(id => ({
        id, nazev: ZK_VEKY[id].nazev, popis: ZK_VEKY[id].popis,
        vyska: ZK_VEKY[id].vyska, roky: ZK_VEKY[id].roky
      })),
      tela: (Object.keys(ZK_TELA) as (keyof typeof ZK_TELA)[]).map(id => ({
        id, nazev: ZK_TELA[id].nazev, popis: ZK_TELA[id].popis
      })),
      vychozi: vychoziVzhled('dospely')
    },
    nastaveni: {
      kategorie: nastaveni.kategorie ?? {},
      ksandyDil: nastaveni.ksandyDil ?? ZK_KSANDY_DIL,
      kontakt: nastaveni.kontakt ?? { text: '', telefon: '', mail: '' },
      ...(nastaveni.prodej ? { prodej: nastaveni.prodej } : {})
    }
  };
  /*
   * Doplňky mimo model a svatební kolekce. Kolekce jdou do seznamu jednou
   * jako názvy a produkty na ně ukazují číslem — „Smaragdová elegance
   * svatby" u čtyř set produktů by jinak byla desítky kilobajtů navíc.
   */
  let extra: ZkExtra[] = [];
  try { extra = extraProKabinu(); } catch { extra = []; }
  if (nastaveni.url) extra = extra.map(e => ({ ...e, url: nastaveni.url!({ url: e.url } as ZkProdukt), trhy: undefined }));
  const kolekce: string[] = [];
  const index = (nazvy?: string[]) => {
    if (!nazvy?.length) return undefined;
    return nazvy.map(n => { let i = kolekce.indexOf(n); if (i < 0) { kolekce.push(n); i = kolekce.length - 1; } return i; });
  };
  /* Související z feedu — jen kódy, které kabina zná (výrobky na modelu a doplňky mimo něj) */
  let sou = new Map<string, string[]>();
  try { sou = souvisejiciZFeedu(); } catch { sou = new Map(); }
  const zname = new Set([...data.produkty.map(p => p.kod), ...extra.map(e => e.kod)]);
  data.produkty = data.produkty.map(p => {
    const { kolekce: k, ...zbytek } = p;
    const ko = index(k);
    const s = (sou.get(p.kod) ?? []).filter(kod => kod !== p.kod && zname.has(kod)).slice(0, 12);
    return { ...zbytek, ...(ko ? { ko } : {}), ...(s.length ? { sou: s } : {}) };
  });
  data.extra = extra.map(e => {
    const { kolekce: k, ...zbytek } = e;
    const ko = index(k);
    return ko ? { ...zbytek, ko } : zbytek;
  });
  if (kolekce.length) data.kolekce = kolekce;
  return data;
}

/** Kolik toho kabina zákazníkovi stáhne — rozhoduje o tom, jak je svižná. */
export function velikost(data: Kabina): { seznamKb: number; postav: number; vrstev: number; produktu: number } {
  return {
    seznamKb: Math.round(JSON.stringify(data).length / 102.4) / 10,
    postav: data.postavy.length,
    vrstev: data.vrstvy.length,
    produktu: data.produkty.length
  };
}
