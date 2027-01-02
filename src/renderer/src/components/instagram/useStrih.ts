import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IgOverview } from '@shared/types';
import type {
  VidProjekt, VidGalerie, VidHudba, VidKlip, VidNalepka, VidTitulek, VidZnelka, VidPrechod, VidPomer, VidZvuk, VidFormat
} from '@shared/videoedit';
import {
  osa, klipyTrhu, zvukTrhu, textTitulku, potize, cas, vyrezStyl, rozdel, doladeni, hlasitostOriginalu, vlozKlipy, vymenKonec, zaverecne, POMERY, MIN_KLIP
} from '@shared/videoedit';
import { api } from '../../api';
import { jeIos } from '../../mobile';
import { useToast } from '../../toast';
import { nakresliNalepku, nakresliTitulek, nalepkaPng, titulekPng } from './videokresba';

/**
 * Střih videa s titulky — všechno kromě vzhledu.
 *
 * Obrazovky jsou dvě (`IgVideo` na počítači, `VideoTelefon` na telefonu),
 * ale záběry, přehrávač, titulky, zvuk, překlad i vykreslení jsou jedny.
 * Oprava tady platí na obou a nemůže se stát, že by telefon uměl něco jinak.
 */

/** Jak dlouhý úsek se z nového videa nabídne, když je delší než reel. */
const NABIDKA = 12;

export function useStrih({ overview, postId }: { overview: IgOverview; postId: number | null }) {
  const toast = useToast();
  const [p, setP] = useState<VidProjekt | null>(null);
  const [lang, setLang] = useState('');
  const [vybrany, setVybrany] = useState<string | null>(null);
  const [znelky, setZnelky] = useState<VidZnelka[]>([]);
  const [znelkyOtevrene, setZnelkyOtevrene] = useState(false);
  const [ffmpeg, setFfmpeg] = useState<{ ok: boolean; note: string } | null>(null);
  const [prubeh, setPrubeh] = useState<Record<string, number>>({});
  const [pracuje, setPracuje] = useState('');
  const [nahrava, setNahrava] = useState(false);
  const [prechodMenu, setPrechodMenu] = useState<string | null>(null);
  /** U kterého titulku jsou rozbalené podrobnosti. */
  const [podrobne, setPodrobne] = useState<string | null>(null);
  /**
   * Kde je myš nad časovou osou.
   *
   * Hledat místo klikáním znamená pokaždé přeskočit přehrávač a ztratit,
   * kde se zrovna bylo. Při přejíždění se proto ukáže snímek z toho
   * místa — z pásku, který už je po ruce, takže to nic nestojí.
   */
  const [najeto, setNajeto] = useState<{ cas: number; podil: number } | null>(null);
  /**
   * Velikost náhledu. Na malém se titulky ladí špatně — a právě kvůli
   * nim se sem chodí; na velkém zase není vidět zbytek obrazovky.
   * Proto volba, ne pevná hodnota.
   */
  const [velikostNahledu, setVelikostNahledu] = useState<'s' | 'm' | 'l'>('m');

  /* Přehrávač */
  const platno = useRef<HTMLCanvasElement | null>(null);
  const obal = useRef<HTMLDivElement | null>(null);
  const [hraje, setHraje] = useState(false);
  const [kde, setKde] = useState(0);

  const trhy = useMemo(
    () => overview.markets.filter(m => m.enabled !== false),
    [overview.markets]
  );

  /* ---------- načtení ---------- */

  useEffect(() => {
    if (!postId) return;
    let zive = true;
    (async () => {
      try {
        const projekt = await api.ig.video(postId);
        if (!zive) return;
        setP(projekt);
        setLang(projekt.zdroj || trhy[0]?.lang || 'CS');
        setZnelky(await api.ig.stings());
        try {
          const list = await api.ig.fonts();
          // Seznam může dorazit prázdný i jako nic — nabídka písem se tím
          // jen zkrátí na to, co má aplikace, obrazovka kvůli tomu nepadá
          if (zive) setPisma(Array.isArray(list) ? list : []);
        } catch { /* bez seznamu se použije písmo aplikace */ }
        /* Na telefonu video skládá systém, ffmpeg není potřeba */
        const tool = jeIos() ? { ok: true, note: '' } : await api.media.ffmpeg();
        if (zive) setFfmpeg({ ok: tool.ok, note: tool.note });
      } catch (e: any) {
        toast(e.message, 'error');
      }
    })();
    return () => { zive = false; };
  }, [postId]);

  useEffect(() => {
    const off = api.on('ig:videoStep', (payload: any) => {
      if (payload?.lang) setPrubeh(prev => ({ ...prev, [payload.lang]: payload.percent ?? 0 }));
    });
    return off;
  }, []);

  /**
   * Ukládá se **po každé změně**, zpožděně o půl sekundy.
   *
   * Časová osa se ladí desítkami drobných tahů a „neuložil jsem to" je
   * tady nejhorší možná chyba: přijde se o práci, kterou nejde zopakovat
   * z hlavy. Zpoždění je jen proto, aby se při tažení neukládalo
   * šedesátkrát za sekundu.
   */
  const casovac = useRef<number | null>(null);
  const uloz = useCallback((next: VidProjekt) => {
    setP(next);
    if (casovac.current) window.clearTimeout(casovac.current);
    casovac.current = window.setTimeout(() => {
      api.ig.videoSave(next).catch((e: any) => toast(e.message, 'error'));
    }, 500);
  }, [toast]);

  /* ---------- záběry daného trhu ---------- */

  const vlastniKlipy = !!(p && lang !== p.zdroj && p.trhy?.[lang]?.klipy?.length);
  const klipy = useMemo(() => (p ? klipyTrhu(p, lang) : []), [p, lang]);
  const rozvrzeni = useMemo(() => osa(klipy), [klipy]);
  const delka = rozvrzeni.delka;
  const rozmer = POMERY[(p?.pomer ?? '9:16') as VidPomer];

  /** Zapíše záběry tam, kam patří: společné, nebo vlastní pro trh. */
  const zapisKlipy = useCallback((list: VidKlip[]) => {
    if (!p) return;
    if (vlastniKlipy) {
      uloz({ ...p, trhy: { ...p.trhy, [lang]: { ...(p.trhy[lang] ?? {}), klipy: list } } });
    } else {
      uloz({ ...p, klipy: list });
    }
  }, [p, lang, vlastniKlipy, uloz]);

  /* ---------- písma pro titulky ---------- */

  /**
   * Písmo se do okna musí nejdřív načíst.
   *
   * Titulky kreslí okno na plátno, takže s písmem pracuje **prohlížeč**,
   * ne ffmpeg — stačí mu soubor z disku, který se podává tímtéž vlastním
   * protokolem jako video. Načítá se až ve chvíli, kdy si ho někdo
   * vybere: projít při otevření pár set systémových písem by znamenalo
   * čekat na obrazovku, která se většinou používá s výchozím.
   */
  const [pisma, setPisma] = useState<{ nazev: string; soubor: string; vlastni?: boolean }[]>([]);
  const nactenaPisma = useRef<Set<string>>(new Set());

  const nactiPismo = useCallback(async (nazev: string) => {
    if (!nazev || nactenaPisma.current.has(nazev)) return;
    const f = pisma.find(x => x.nazev === nazev);
    // Písmo systému telefonu zná prohlížeč jménem, není co nahrávat
    if (!f?.soubor) return;
    nactenaPisma.current.add(nazev);
    try {
      const url = await api.ig.fontUrl(f.soubor);
      const face = new FontFace(nazev, `url("${url}")`);
      await face.load();
      (document.fonts as any).add(face);
      // Překreslit náhled, ať se nové písmo projeví hned
      setKde(k => k + 0.0001);
    } catch {
      nactenaPisma.current.delete(nazev);
      toast(`Písmo ${nazev} se nepodařilo načíst — zkus jiný soubor.`, 'error');
    }
  }, [pisma, toast]);

  useEffect(() => {
    if (!p) return;
    const chce = new Set<string>();
    if (p.pismo) chce.add(p.pismo);
    for (const t of p.titulky) if (t.pismo) chce.add(t.pismo);
    for (const nazev of chce) void nactiPismo(nazev);
  }, [p, nactiPismo]);

  /* ---------- adresy souborů pro přehrávač ---------- */

  const adresy = useRef<Map<string, string>>(new Map());
  const adresa = useCallback(async (soubor: string): Promise<string> => {
    const mam = adresy.current.get(soubor);
    if (mam) return mam;
    const url = await api.ig.videoUrl(soubor);
    adresy.current.set(soubor, url);
    return url;
  }, []);

  /* ---------- přehrávání ---------- */

  /**
   * Náhled má **dva obrazy**, ne jeden.
   *
   * Přechod je ze své podstaty chvíle, kdy jsou vidět oba záběry naráz —
   * s jedním přehrávačem se ukázat nedá. Dřív se proto překryv
   * přeskakoval a prolnutí se v náhledu nikdy neobjevilo: člověk si
   * vybral přechod, nic neviděl a došel k závěru, že přechody nefungují.
   * Teď druhý obraz dojede připravený a přes první se podle druhu
   * přechodu prolne, zatmí, přijede nebo otevře kruhem.
   *
   * Prolínání kreslí přímo smyčka snímků do stylů prvků — ne přes stav
   * Reactu. Šedesát překreslení za sekundu kvůli průhlednosti by bylo
   * plýtvání a náhled by sebou cukal.
   */
  const vidA = useRef<HTMLVideoElement | null>(null);
  const vidB = useRef<HTMLVideoElement | null>(null);
  const zavoj = useRef<HTMLDivElement | null>(null);
  const hlavniRef = useRef<'a' | 'b'>('a');
  const [hlavni, setHlavni] = useState<'a' | 'b'>('a');
  /** Co je zrovna v kterém obrazu — podle identifikátoru záběru. */
  const vElementu = useRef<{ a: string | null; b: string | null }>({ a: null, b: null });
  const hranyIndex = useRef(0);
  const prichystano = useRef(false);
  const prepina = useRef(false);

  const elHlavni = () => (hlavniRef.current === 'a' ? vidA.current : vidB.current);
  const elDruhy = () => (hlavniRef.current === 'a' ? vidB.current : vidA.current);
  const kterySlot = (el: HTMLVideoElement | null): 'a' | 'b' => (el === vidA.current ? 'a' : 'b');

  /** Výřez se promítá i do náhledu — jinak by se ořez ladil naslepo. */
  const nastavVyrez = useCallback((el: HTMLVideoElement | null, k: VidKlip | undefined, navic = '') => {
    if (!el) return;
    const zaklad = k ? vyrezStyl(k).transform : 'none';
    el.style.transform = navic
      ? `${navic} ${zaklad === 'none' ? '' : zaklad}`.trim()
      : zaklad;
  }, []);

  const nacti = useCallback(async (el: HTMLVideoElement | null, k: VidKlip | undefined) => {
    if (!el || !k) return;
    const slot = kterySlot(el);
    if (vElementu.current[slot] !== k.id) {
      el.src = await adresa(k.soubor);
      vElementu.current[slot] = k.id;
      await new Promise<void>(hotovo => {
        const ok = () => { el.removeEventListener('loadedmetadata', ok); hotovo(); };
        el.addEventListener('loadedmetadata', ok);
        window.setTimeout(hotovo, 4000);
      });
    }
    nastavVyrez(el, k);
  }, [adresa, nastavVyrez]);

  /** Konec přechodu: druhý obraz se schová a vrátí do výchozí podoby. */
  const zrusPrechod = useCallback(() => {
    const b = elDruhy();
    if (b) { b.style.opacity = '0'; b.style.clipPath = 'none'; }
    if (zavoj.current) zavoj.current.style.opacity = '0';
    prichystano.current = false;
  }, []);

  /** Který záběr běží v čase `t` výsledného videa. */
  const klipV = useCallback((t: number) => {
    for (let i = klipy.length - 1; i >= 0; i--) {
      if (t >= rozvrzeni.místa[i].start - 0.0001) return i;
    }
    return klipy.length ? 0 : -1;
  }, [klipy, rozvrzeni]);

  const skoc = useCallback(async (t: number, pustit = false) => {
    const cíl = Math.max(0, Math.min(delka, t));
    setKde(cíl);
    const i = klipV(cíl);
    if (i < 0) return;
    hranyIndex.current = i;
    zrusPrechod();
    const k = klipy[i];
    const el = elHlavni();
    if (!el) return;
    await nacti(el, k);
    el.currentTime = k.od + (cíl - rozvrzeni.místa[i].start);
    el.style.opacity = '1';
    if (pustit) { try { await el.play(); } catch { /* prohlížeč občas odmítne */ } }
  }, [delka, klipV, klipy, rozvrzeni, nacti, zrusPrechod]);

  /** Jak má přechod vypadat v daném podílu (0 = ještě první, 1 = už druhý). */
  const kresliPrechod = useCallback((druh: VidPrechod, podil: number, dalsi: VidKlip) => {
    const a = elHlavni();
    const b = elDruhy();
    if (!a || !b) return;
    const kryt = zavoj.current;
    b.style.clipPath = 'none';
    nastavVyrez(b, dalsi);
    if (kryt) kryt.style.opacity = '0';

    if (druh === 'cerna' || druh === 'bila') {
      /*
       * Přes barvu: v první půlce se zatmívá první záběr, ve druhé
       * vysvitne druhý. Výměna je přesně uprostřed, kdy je obraz celý
       * krytý — jinak by v půlce probleskl skok.
       */
      if (kryt) {
        kryt.style.background = druh === 'cerna' ? '#000' : '#fff';
        kryt.style.opacity = String(1 - Math.abs(2 * podil - 1));
      }
      b.style.opacity = podil >= 0.5 ? '1' : '0';
      return;
    }
    if (druh === 'posun') {
      b.style.opacity = '1';
      nastavVyrez(b, dalsi, `translateX(${((1 - podil) * 100).toFixed(2)}%)`);
      return;
    }
    if (druh === 'kruh') {
      b.style.opacity = '1';
      b.style.clipPath = `circle(${(podil * 75).toFixed(1)}% at 50% 50%)`;
      return;
    }
    // prolínačka i rozpad — v náhledu obojí prolnutím, ve videu se liší
    b.style.opacity = podil.toFixed(3);
  }, [nastavVyrez]);

  /*
   * Hodiny přehrávání celé osy.
   *
   * Čas se nebere z `<video>` přímo: element zná jen svůj soubor, kdežto
   * časová osa je slepená z několika. Běží se proto podle **indexu
   * právě hraného záběru**, ne podle dopočítávání z času — to se rozbilo
   * přesně na přechodu, který se s oběma záběry překrývá.
   */
  useEffect(() => {
    if (!hraje || rezimRef.current === 'zaber') return;
    let zive = true;
    const tik = () => {
      if (!zive) return;
      const el = elHlavni();
      const i = hranyIndex.current;
      const k = klipy[i];
      if (el && k) {
        const misto = rozvrzeni.místa[i];
        const cas = misto.start + Math.max(0, el.currentTime - k.od);
        setKde(Math.min(delka, cas));

        const dalsi = klipy[i + 1];
        const mistoDalsi = rozvrzeni.místa[i + 1];
        const prechodem = !!dalsi && mistoDalsi.prechod > 0 && dalsi.prechod !== 'zadny';

        if (dalsi && !prepina.current) {
          // Druhý obraz se chystá s předstihem, ať v okamžiku přechodu
          // nenaskakuje černá, než se soubor otevře
          const kdyChystat = prechodem ? mistoDalsi.start - 0.4 : k.do - 0.4 + (misto.start - k.od);
          if (!prichystano.current && cas >= kdyChystat) {
            prichystano.current = true;
            const b = elDruhy();
            void (async () => {
              await nacti(b, dalsi);
              if (b) {
                b.currentTime = dalsi.od;
                b.style.opacity = '0';
                try { await b.play(); } catch { /* prohlížeč občas odmítne */ }
              }
            })();
          }

          if (prechodem && cas >= mistoDalsi.start) {
            const podil = Math.max(0, Math.min(1, (cas - mistoDalsi.start) / mistoDalsi.prechod));
            kresliPrechod(dalsi.prechod, podil, dalsi);
            if (podil >= 1) {
              prepina.current = true;
              const novy = hlavniRef.current === 'a' ? 'b' : 'a';
              const stary = elHlavni();
              hlavniRef.current = novy;
              setHlavni(novy);
              hranyIndex.current = i + 1;
              prichystano.current = false;
              prepina.current = false;
              if (stary) { stary.pause(); stary.style.opacity = '0'; }
              const b = elHlavni();
              if (b) { b.style.opacity = '1'; b.style.clipPath = 'none'; nastavVyrez(b, dalsi); }
              if (zavoj.current) zavoj.current.style.opacity = '0';
            }
          } else if (!prechodem && el.currentTime >= k.do - 0.03) {
            // Tvrdý střih: výměna obrazu v jednom snímku
            prepina.current = true;
            const novy = hlavniRef.current === 'a' ? 'b' : 'a';
            const stary = elHlavni();
            hlavniRef.current = novy;
            setHlavni(novy);
            hranyIndex.current = i + 1;
            prichystano.current = false;
            prepina.current = false;
            if (stary) { stary.pause(); stary.style.opacity = '0'; }
            const b = elHlavni();
            if (b) { b.style.opacity = '1'; nastavVyrez(b, dalsi); }
          }
        } else if (!dalsi && el.currentTime >= k.do - 0.03) {
          setHraje(false);
          el.pause();
          setKde(delka);
          return;
        }
      }
      requestAnimationFrame(tik);
    };
    requestAnimationFrame(tik);
    return () => { zive = false; };
  }, [hraje, klipy, rozvrzeni, delka, nacti, kresliPrechod, nastavVyrez]);

  /* ---------- režim zkracování jednoho záběru ---------- */

  /**
   * Zkracování má **vlastní náhled**.
   *
   * Dřív ukazoval přehrávač čas ve výsledném videu, zatímco úchyty
   * výstřižku pracují s časem ve zdrojovém souboru — a tlačítko
   * „Začátek tady" bralo zdrojový čas. Dva různé časy pod jedním údajem
   * se nedaly přečíst a nebylo poznat, k čemu se „tady" vztahuje.
   * Ve zkracování proto náhled přepne na **celý zdroj vybraného záběru**
   * a pod ním stojí, že je to zdroj a jak je dlouhý.
   */
  const [rezim, setRezim] = useState<'osa' | 'zaber'>('osa');
  const rezimRef = useRef<'osa' | 'zaber'>('osa');
  useEffect(() => { rezimRef.current = rezim; }, [rezim]);
  const [kdeZdroj, setKdeZdroj] = useState(0);
  /** Běží „přehrát jen výstřižek"? Pak se na konci výstřižku zastaví. */
  const jenVystrizek = useRef(false);

  const doZaberu = useCallback(async (k: VidKlip, kam?: number) => {
    setRezim('zaber');
    setHraje(false);
    zrusPrechod();
    const el = elHlavni();
    const b = elDruhy();
    if (b) { b.pause(); b.style.opacity = '0'; }
    if (!el) return;
    el.pause();
    await nacti(el, k);
    el.style.opacity = '1';
    el.currentTime = kam ?? k.od;
    setKdeZdroj(el.currentTime);
  }, [nacti, zrusPrechod]);

  useEffect(() => {
    if (rezim !== 'zaber' || !hraje) return;
    let zive = true;
    const tik = () => {
      if (!zive) return;
      const el = elHlavni();
      const k = klipy.find(x => x.id === vybrany);
      if (el && k) {
        setKdeZdroj(el.currentTime);
        if (jenVystrizek.current && el.currentTime >= k.do - 0.03) {
          el.pause();
          setHraje(false);
          jenVystrizek.current = false;
          return;
        }
      }
      requestAnimationFrame(tik);
    };
    requestAnimationFrame(tik);
    return () => { zive = false; };
  }, [rezim, hraje, klipy, vybrany]);

  /*
   * Hned po otevření se navede první záběr.
   *
   * Bez toho zůstal náhled černý, dokud se na něj nekleplo — a protože
   * je to jediné místo, kde je vidět, jak titulky vypadají, vypadalo to,
   * jako by se střih vůbec nenačetl.
   */
  useEffect(() => {
    if (klipy.length === 0 || hraje || rezim === 'zaber') return;
    const slot = hlavniRef.current;
    const porad = klipy.some(k => k.id === vElementu.current[slot]);
    if (!porad) void skoc(0);
  }, [klipy, hraje, rezim, skoc]);

  const prehraj = useCallback(async () => {
    const el = elHlavni();
    if (hraje) {
      el?.pause();
      elDruhy()?.pause();
      setHraje(false);
      return;
    }
    if (rezim === 'osa' && kde >= delka - 0.05) await skoc(0);
    setHraje(true);
    try { await el?.play(); } catch { /* prohlížeč občas odmítne */ }
  }, [hraje, kde, delka, skoc, rezim]);

  /* Obrázky samolepek pro plátno */
  const [obrazky, setObrazky] = useState<Record<string, HTMLImageElement>>({});
  const nactiObrazek = useCallback(async (id: string): Promise<HTMLImageElement | null> => {
    const src = await api.ig.galerieObrazek(id);
    if (!src) return null;
    const img = new Image();
    img.src = src;
    await img.decode();
    setObrazky(x => ({ ...x, [id]: img }));
    return img;
  }, []);
  const chceObrazky = [...new Set((p?.nalepky ?? []).flatMap(n => (n.obrazek ? [n.obrazek] : [])))].join();
  useEffect(() => {
    for (const id of chceObrazky.split(',')) if (id && !obrazky[id]) void nactiObrazek(id).catch(() => { /* ohlásí se při vykreslení */ });
  }, [chceObrazky]);

  /* Náhled mění velikost (klávesnice, zvětšení) — plátno se musí překreslit, jinak je text roztažený */
  const [velikostPlatna, setVelikostPlatna] = useState('');
  const maNahled = klipy.length > 0;
  useEffect(() => {
    const box = obal.current;
    if (!box) return;
    const hlidac = new ResizeObserver(() => setVelikostPlatna(`${box.clientWidth}×${box.clientHeight}`));
    hlidac.observe(box);
    return () => hlidac.disconnect();
  }, [maNahled]);

  /* Titulky nad videem — kreslí je tentýž kód, který je pak vypaluje */
  useEffect(() => {
    const c = platno.current;
    const box = obal.current;
    if (!c || !box || !p) return;
    // Podle hustoty displeje, jinak je písmo na telefonu rozmazané
    const hustota = Math.min(3, window.devicePixelRatio || 1);
    const sirka = Math.round(box.clientWidth * hustota);
    const vyska = Math.round(box.clientHeight * hustota);
    if (c.width !== sirka || c.height !== vyska) { c.width = sirka; c.height = vyska; }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, sirka, vyska);
    // Ve zkracování se titulky nekreslí — tam jde o obraz, ne o text
    if (rezim === 'zaber') return;
    for (const n of p.nalepky ?? []) {
      if (kde >= n.od - 0.001 && kde <= n.do) nakresliNalepku(ctx, sirka, vyska, n, n.obrazek ? obrazky[n.obrazek] : undefined);
    }
    for (const t of p.titulky) {
      if (kde < t.od - 0.001 || kde > t.do) continue;
      const text = textTitulku(t, lang, p.zdroj);
      if (!text) continue;
      nakresliTitulek(ctx, sirka, vyska,
        { text, styl: t.styl, pozice: t.pozice, ...doladeni(t), pismo: t.pismo || p.pismo || '' });
    }
  }, [kde, p, lang, rezim, velikostNahledu, velikostPlatna, obrazky]);

  /* ---------- práce se záběry ---------- */

  const pridejKlipy = useCallback(async (odkud?: 'kamera' | 'knihovna') => {
    if (!p) return;
    if (jeIos()) setPracuje('Načítám video…');
    try {
      const vybrane = await api.ig.videoPick(odkud);
      if (vybrane.length === 0) return;
      const nove: VidKlip[] = vybrane.map(v => ({
        id: crypto.randomUUID(),
        soubor: v.soubor,
        zdrojDelka: v.delka,
        od: 0,
        /*
         * Vkládá se **celé** video. Dřív se z něj bralo prvních dvanáct
         * sekund s úmyslem ušetřit práci — jenže nikdo o to nežádal a
         * nebylo to nikde vidět: video se po vložení tvářilo kratší,
         * než jaké je, a vypadalo to jako chyba. Zkrátit ho jde jedním
         * tahem a je u toho vidět, co se zahazuje.
         */
        do: v.delka > 0 ? v.delka : NABIDKA,
        prechod: 'zadny',
        prechodDelka: 0.5
      }));
      zapisKlipy(vlozKlipy(klipy, nove));
      if (!vybrany) setVybrany(nove[0].id);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      if (jeIos()) setPracuje('');
    }
  }, [p, klipy, vybrany, zapisKlipy, toast]);

  const pridejZnelku = useCallback((z: VidZnelka, kam: 'zacatek' | 'konec') => {
    const novy: VidKlip = {
      id: crypto.randomUUID(),
      soubor: z.soubor,
      zdrojDelka: z.delka,
      od: 0,
      do: z.delka > 0 ? z.delka : 3,
      prechod: kam === 'konec' ? 'prolinacka' : 'zadny',
      prechodDelka: 0.4,
      znelka: true
    };
    const list = kam === 'zacatek'
      // Znělka na začátku nemůže mít přechod „před sebou" — a ten, co byl
      // u prvního záběru, se teď hodí na spoj mezi znělkou a záběrem
      ? [{ ...novy, prechod: 'zadny' as VidPrechod }, ...klipy.map((k, i) =>
          i === 0 ? { ...k, prechod: k.prechod === 'zadny' ? 'prolinacka' as VidPrechod : k.prechod } : k)]
      : [...klipy, novy];
    zapisKlipy(list);
    setZnelkyOtevrene(false);
  }, [klipy, zapisKlipy]);

  const smazKlip = useCallback((id: string) => {
    const list = klipy.filter(k => k.id !== id);
    // První záběr nemá co prolínat — přechod u něj by se ve výsledku ztratil
    if (list.length) list[0] = { ...list[0], prechod: 'zadny' };
    zapisKlipy(list);
    if (vybrany === id) setVybrany(list[0]?.id ?? null);
  }, [klipy, vybrany, zapisKlipy]);

  const upravKlip = useCallback((id: string, patch: Partial<VidKlip>) => {
    zapisKlipy(klipy.map(k => (k.id === id ? { ...k, ...patch } : k)));
  }, [klipy, zapisKlipy]);

  /* Tažení úchytů výstřižku nad zdrojovým videem */
  const strihRef = useRef<HTMLDivElement | null>(null);
  const strih = useRef<{ id: string; konec: 'od' | 'do' } | null>(null);

  const zacniStrih = (e: React.PointerEvent, konec: 'od' | 'do') => {
    if (!vybrany) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    strih.current = { id: vybrany, konec };
  };

  const behemStrihu = (e: React.PointerEvent) => {
    const t = strih.current;
    const box = strihRef.current;
    if (!t || !box) return;
    const k = klipy.find(x => x.id === t.id);
    if (!k) return;
    const r = box.getBoundingClientRect();
    const podil = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const cas = podil * Math.max(0.1, k.zdrojDelka);
    if (t.konec === 'od') {
      upravKlip(k.id, { od: Math.max(0, Math.min(cas, k.do - MIN_KLIP)) });
    } else {
      upravKlip(k.id, { do: Math.min(k.zdrojDelka || cas, Math.max(cas, k.od + MIN_KLIP)) });
    }
    /*
     * Během tažení se přehrávač posune na místo, kam se zrovna sahá.
     * Stříhat podle čísel na posuvníku znamená hádat — tady je vidět
     * snímek, na kterém záběr začne nebo skončí.
     */
    const el = elHlavni();
    if (el && rezimRef.current === 'zaber') { el.currentTime = cas; setKdeZdroj(cas); }
  };

  const konecStrihu = () => { strih.current = null; };

  /* Přetažení záběru na jiné místo */
  const tahany = useRef<string | null>(null);
  const [nad, setNad] = useState<string | null>(null);
  const pust = useCallback((cilId: string) => {
    const zId = tahany.current;
    tahany.current = null;
    setNad(null);
    if (!zId || zId === cilId) return;
    const list = [...klipy];
    const from = list.findIndex(k => k.id === zId);
    const to = list.findIndex(k => k.id === cilId);
    if (from < 0 || to < 0) return;
    const [kus] = list.splice(from, 1);
    list.splice(to, 0, kus);
    if (list.length) list[0] = { ...list[0], prechod: 'zadny' };
    zapisKlipy(list);
  }, [klipy, zapisKlipy]);

  /* ---------- náhledy snímků do časové osy ---------- */

  /**
   * Pásek snímků pod bloky záběrů.
   *
   * Posouvat titulek podle čísel znamená pamatovat si, co v tu chvíli
   * v obraze je. Na pásku je to vidět — a při tažení se navíc přehrávač
   * posune na místo úchytu, takže se titulek dá umístit na konkrétní
   * záběr, ne na sekundu.
   *
   * Snímky bere okno z téhož souboru, který přehrává: nakreslí si je na
   * plátno. Vytahovat je ffmpegem by znamenalo čekat na převod a mít
   * někde na disku desítky dočasných obrázků.
   */
  const [snimky, setSnimky] = useState<Record<string, string[]>>({});
  /** Pásek přes **celý zdroj** vybraného záběru — podklad pro výstřižek. */
  const [zdrojSnimky, setZdrojSnimky] = useState<Record<string, string[]>>({});

  /*
   * Snímky se kreslí jedním pomocným přehrávačem a postupně, ne naráz:
   * deset přetočení najednou nad jedním souborem si prohlížeč rozhodí
   * a vrátí deset stejných obrázků.
   */
  const vytahni = useCallback(async (soubor: string, casy: number[]): Promise<string[]> => {
    if (jeIos()) return api.ig.videoSnimky(soubor, casy, 64);
    const url = await adresa(soubor);
    const el = document.createElement('video');
    el.muted = true;
    /*
     * `auto`, ne `metadata`. S `metadata` se načte jen délka a rozměry —
     * první snímek se nedekóduje, `loadeddata` nepřijde a vytahování
     * snímků čekalo marně do vypršení času. Proto u pásků i u konců
     * střihu pořád stálo „načítám snímek…".
     */
    el.preload = 'auto';
    el.playsInline = true;
    /*
     * A musí být ve stránce. Odpojený prvek Chromium dekódovat nemusí,
     * takže z něj plátno vytáhne prázdno. Je schovaný za okrajem, ne
     * přes `display: none` — to by dekódování zase vyplo.
     */
    el.style.cssText = 'position:fixed;left:-9999px;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
    document.body.appendChild(el);
    el.src = url;
    await new Promise<void>(ok => {
      const hotovo = () => { el.removeEventListener('loadeddata', hotovo); ok(); };
      el.addEventListener('loadeddata', hotovo);
      window.setTimeout(ok, 6000);
    });
    const out: string[] = [];
    for (const kdy of casy) {
      const obr = await new Promise<string>(hotovo => {
        const strop = window.setTimeout(() => hotovo(''), 4000);
        el.onseeked = () => {
          window.clearTimeout(strop);
          try {
            const c = document.createElement('canvas');
            c.width = 64;
            c.height = Math.max(16, Math.round(64 * (el.videoHeight / Math.max(1, el.videoWidth))));
            c.getContext('2d')?.drawImage(el, 0, 0, c.width, c.height);
            hotovo(c.toDataURL('image/jpeg', 0.6));
          } catch { hotovo(''); }
        };
        el.currentTime = kdy;
      });
      if (obr) out.push(obr);
    }
    el.src = '';
    el.remove();
    return out;
  }, [adresa]);

  useEffect(() => {
    if (klipy.length === 0) return;
    let zive = true;
    (async () => {
      for (const k of klipy) {
        if (!zive) break;
        const delkaKlipu = Math.max(0.2, k.do - k.od);
        const kolik = Math.max(1, Math.min(8, Math.round((delkaKlipu / Math.max(1, delka)) * 14)));
        const casy = Array.from({ length: kolik },
          (_x, i) => k.od + (delkaKlipu * (i + 0.5)) / kolik);
        try {
          const rada = await vytahni(k.soubor, casy);
          if (zive) setSnimky(prev => ({ ...prev, [k.id]: rada }));
        } catch { /* jeden nepovedený pásek zbytek osy nerozbije */ }
      }
    })();
    return () => { zive = false; };
    // Přepočítá se, jen když se změní soubory nebo výstřižky — ne při každém tahu
  }, [klipy.map(k => `${k.id}:${k.soubor}:${k.od}:${k.do}`).join('|'), delka, vytahni]);

  /**
   * Snímky v místech střihu.
   *
   * Posouvat úchyt podle čísel znamená hádat, čím záběr začne a skončí.
   * Tady jsou ty dva snímky vidět vedle sebe — a třetí ukazuje, kde by
   * se záběr rozdělil. Dotahuje se se zpožděním, aby se při tažení
   * nevytahoval snímek po každém pixelu.
   */
  const [koncovky, setKoncovky] = useState<Record<string, string>>({});

  useEffect(() => {
    const k = klipy.find(x => x.id === vybrany);
    if (!k) return;
    let zive = true;
    const casovac = window.setTimeout(async () => {
      try {
        const [zacatek, konec] = await vytahni(k.soubor, [k.od, Math.max(0, k.do - 0.05)]);
        if (!zive) return;
        setKoncovky(prev => ({ ...prev, [`${k.id}:od`]: zacatek || '', [`${k.id}:do`]: konec || '' }));
      } catch { /* bez snímků se stříhá dál, jen hůř */ }
    }, 260);
    return () => { zive = false; window.clearTimeout(casovac); };
  }, [vybrany, klipy, vytahni]);

  /* Snímek v místě, kde stojí náhled — podklad pro rozdělení */
  useEffect(() => {
    const k = klipy.find(x => x.id === vybrany);
    if (!k || rezim !== 'zaber') return;
    let zive = true;
    const casovac = window.setTimeout(async () => {
      try {
        const [ted] = await vytahni(k.soubor, [kdeZdroj]);
        if (zive) setKoncovky(prev => ({ ...prev, [`${k.id}:ted`]: ted || '' }));
      } catch { /* nevadí */ }
    }, 320);
    return () => { zive = false; window.clearTimeout(casovac); };
  }, [vybrany, klipy, kdeZdroj, rezim, vytahni]);

  /* Pásek přes celý zdroj vybraného záběru — aby bylo vidět, z čeho se stříhá */
  useEffect(() => {
    const k = klipy.find(x => x.id === vybrany);
    if (!k || !k.zdrojDelka || zdrojSnimky[k.id]) return;
    let zive = true;
    (async () => {
      const casy = Array.from({ length: 10 }, (_x, i) => (k.zdrojDelka * (i + 0.5)) / 10);
      try {
        const rada = await vytahni(k.soubor, casy);
        if (zive) setZdrojSnimky(prev => ({ ...prev, [k.id]: rada }));
      } catch { /* bez pásku se stříhá dál, jen hůř */ }
    })();
    return () => { zive = false; };
  }, [vybrany, klipy, zdrojSnimky, vytahni]);

  /** Snímek nejblíž danému času výsledného videa — z už vytažených pásků. */
  const snimekV = useCallback((t: number): string => {
    const i = klipV(t);
    if (i < 0) return '';
    const rada = snimky[klipy[i]?.id] ?? [];
    if (rada.length === 0) return '';
    const misto = rozvrzeni.místa[i];
    const podil = Math.max(0, Math.min(0.999, (t - misto.start) / Math.max(0.1, misto.delka)));
    return rada[Math.min(rada.length - 1, Math.floor(podil * rada.length))] || '';
  }, [klipV, klipy, rozvrzeni, snimky]);

  /* ---------- titulky ---------- */

  const pridejTitulek = useCallback((od?: number, navic: Partial<VidTitulek> = {}) => {
    if (!p) return null;
    const start = Math.max(0, Math.min(od ?? kde, Math.max(0, delka - 1)));
    const konec = Math.min(delka, start + 2.5);
    const novy: VidTitulek = {
      id: crypto.randomUUID(),
      od: start,
      do: konec,
      styl: p.titulky[p.titulky.length - 1]?.styl ?? 'klasik',
      pozice: p.titulky[p.titulky.length - 1]?.pozice ?? 'dole',
      texty: { [p.zdroj]: '' },
      ...navic
    };
    uloz({ ...p, titulky: [...p.titulky, novy].sort((a, b) => a.od - b.od) });
    return novy;
  }, [p, kde, delka, uloz]);

  const upravTitulek = useCallback((id: string, patch: Partial<VidTitulek>) => {
    if (!p) return;
    uloz({ ...p, titulky: p.titulky.map(t => (t.id === id ? { ...t, ...patch } : t)) });
  }, [p, uloz]);

  const textTitulku2 = useCallback((t: VidTitulek, hodnota: string) => {
    if (!p) return;
    upravTitulek(t.id, { texty: { ...t.texty, [lang]: hodnota } });
  }, [p, lang, upravTitulek]);

  /**
   * Přesun náhledu na titulek.
   *
   * Titulek patří k celému videu, ne k jednomu záběru — takže se náhled
   * zároveň vrátí z režimu zkracování. Bez toho se text psal naslepo:
   * v náhledu stál zdrojový soubor jednoho záběru a jak titulek vypadá,
   * se poznalo až po vykreslení.
   */
  const naTitulek = useCallback((t: VidTitulek | VidNalepka) => {
    const uvnitr = rezimRef.current === 'osa' && kde >= t.od && kde <= t.do;
    if (uvnitr) return;
    setRezim('osa');
    setVybrany(null);
    void skoc(t.od + Math.min(0.15, Math.max(0.02, (t.do - t.od) / 4)));
  }, [kde, skoc]);

  const smazTitulek = useCallback((id: string) => {
    if (!p) return;
    uloz({ ...p, titulky: p.titulky.filter(t => t.id !== id) });
  }, [p, uloz]);

  /* Tažení titulku po časové ose */
  const osaRef = useRef<HTMLDivElement | null>(null);
  const tah = useRef<{ id: string; druh: 'celý' | 'od' | 'do'; x: number; od: number; do: number } | null>(null);

  const zacniTah = (e: React.PointerEvent, t: VidTitulek | VidNalepka, druh: 'celý' | 'od' | 'do') => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    tah.current = { id: t.id, druh, x: e.clientX, od: t.od, do: t.do };
  };

  const behemTahu = (e: React.PointerEvent) => {
    const t = tah.current;
    const box = osaRef.current;
    if (!t || !box || !p) return;
    const naSekundu = box.clientWidth / Math.max(0.5, delka);
    const posun = (e.clientX - t.x) / naSekundu;
    const nalepka = p.nalepky?.find(x => x.id === t.id);
    const titulek = nalepka ?? p.titulky.find(x => x.id === t.id);
    if (!titulek) return;
    const uprav = nalepka ? upravNalepku : upravTitulek;
    let kam = titulek.od;
    if (t.druh === 'celý') {
      const sirka = t.do - t.od;
      const od = Math.max(0, Math.min(delka - sirka, t.od + posun));
      uprav(t.id, { od, do: od + sirka });
      kam = od;
    } else if (t.druh === 'od') {
      kam = Math.max(0, Math.min(t.do - 0.3, t.od + posun));
      uprav(t.id, { od: kam });
    } else {
      kam = Math.min(delka, Math.max(t.od + 0.3, t.do + posun));
      uprav(t.id, { do: kam });
    }
    /*
     * Přehrávač jde s úchytem. Bez toho se titulek posouval podle čísel
     * a co je v tu chvíli v obraze, se zjistilo až po puštění.
     */
    void skoc(kam);
  };

  const konecTahu = () => {
    if (!tah.current || !p) { tah.current = null; return; }
    tah.current = null;
    // Po tažení se titulky srovnají podle času, ať seznam odpovídá obrazu
    uloz({ ...p, titulky: [...p.titulky].sort((a, b) => a.od - b.od) });
  };

  /* ---------- zvuk ---------- */

  const zvuk = p ? zvukTrhu(p, lang) : { druh: 'original' as const };

  const zapisZvuk = useCallback((patch: Partial<VidZvuk>) => {
    if (!p) return;
    const novy = { ...zvuk, ...patch };
    uloz({ ...p, trhy: { ...p.trhy, [lang]: { ...(p.trhy[lang] ?? {}), zvuk: novy } } });
  }, [p, lang, zvuk, uloz]);

  const vyberZvuk = useCallback(async () => {
    try {
      const v = await api.ig.videoPickAudio();
      if (!v) return;
      zapisZvuk({ druh: 'soubor', soubor: v.soubor, od: 0, do: v.delka || delka, zdrojDelka: v.delka });
    } catch (e: any) {
      toast(e.message, 'error');
    }
  }, [zapisZvuk, delka, toast]);

  /**
   * Nahrávání z mikrofonu.
   *
   * Nahrává **okno**, ne hlavní proces: přístup k mikrofonu má prohlížeč.
   * Hotové bajty se pošlou k uložení, protože v okně by zůstaly jen do
   * zavření a ffmpeg by je neměl odkud vzít.
   */
  const rekorder = useRef<MediaRecorder | null>(null);
  const kusy = useRef<Blob[]>([]);

  const zacniNahravat = useCallback(async () => {
    if (!postId) return;
    if (jeIos()) {
      try { await api.ig.hlasStart(); setNahrava(true); } catch (e: any) { toast(e.message, 'error'); }
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      kusy.current = [];
      rec.ondataavailable = e => { if (e.data.size) kusy.current.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach(t => t.stop());
        try {
          const blob = new Blob(kusy.current, { type: 'audio/webm' });
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const ulozeny = await api.ig.videoRecord(postId, lang, bytes, 'webm');
          if (ulozeny) {
            const info = await api.ig.videoProbe(ulozeny.soubor);
            zapisZvuk({ druh: 'soubor', soubor: info.soubor, od: 0, do: info.delka, zdrojDelka: info.delka });
            toast(`Nahráno ${cas(info.delka)}.`);
          }
        } catch (e: any) {
          toast(e.message, 'error');
        }
      };
      rec.start();
      rekorder.current = rec;
      setNahrava(true);
    } catch {
      toast('K mikrofonu se nepodařilo dostat. Povol aplikaci mikrofon v nastavení systému.', 'error');
    }
  }, [postId, lang, zapisZvuk, toast]);

  const dokonciNahravani = useCallback(async () => {
    if (jeIos()) {
      setNahrava(false);
      try {
        const v = await api.ig.hlasStop();
        if (v) {
          zapisZvuk({ druh: 'soubor', soubor: v.soubor, od: 0, do: v.delka, zdrojDelka: v.delka });
          toast(`Nahráno ${cas(v.delka)}.`);
        }
      } catch (e: any) { toast(e.message, 'error'); }
      return;
    }
    rekorder.current?.stop();
    rekorder.current = null;
    setNahrava(false);
  }, [toast, zapisZvuk]);

  /* ---------- překlad a vykreslení ---------- */

  const [proTrhy, setProTrhy] = useState<string[]>([]);
  useEffect(() => {
    if (p && proTrhy.length === 0) setProTrhy(trhy.map(t => t.lang));
  }, [p, trhy]);

  const prelozit = useCallback(async (kam?: string[]) => {
    if (!p || !postId) return;
    const cile = kam && kam.length ? kam : trhy.map(t => t.lang);
    setPracuje(kam && kam.length === 1 ? `Překládám do ${kam[0]}…` : 'Překládám titulky…');
    try {
      // Poslední úprava se ukládá se zpožděním; překládat a vykreslit se musí to, co je vidět
      await api.ig.videoSave(p);
      const novy = await api.ig.videoTranslate(postId, cile);
      setP(novy);
      toast('Titulky přeloženy.');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setPracuje('');
    }
  }, [p, postId, trhy, toast]);

  /**
   * Vykreslení. Pro každý vybraný trh se nakreslí titulky s jeho textem
   * a pošlou se ffmpegu — proto jeden průchod na trh, ne jeden na všechny.
   */
  const vykreslit = useCallback(async () => {
    if (!p || !postId) return;
    const chyby = potize(p, proTrhy);
    if (chyby.length) { toast(chyby[0], 'error'); return; }
    if (proTrhy.length === 0) { toast('Vyber aspoň jeden trh.', 'error'); return; }

    const nalepky: { id: string; png: string }[] = [];
    for (const n of p.nalepky ?? []) {
      const obr = n.obrazek ? obrazky[n.obrazek] ?? await nactiObrazek(n.obrazek).catch(() => null) : undefined;
      if (obr === null) { toast('Jedna samolepka v tomhle zařízení chybí. Smaž ji, nebo počkej, až se galerie srovná.', 'error'); return; }
      nalepky.push({ id: n.id, png: nalepkaPng(rozmer.sirka, rozmer.vyska, n, obr) });
    }

    setPrubeh({});
    try { await api.ig.videoSave(p); } catch (e: any) { toast(e.message, 'error'); return; }
    for (const trh of proTrhy) {
      setPracuje(`Vykresluji video pro ${trh}…`);
      try {
        const titulky = p.titulky
          .map(t => {
            const text = textTitulku(t, trh, p.zdroj);
            if (!text) return null;
            return {
              id: t.id,
              png: titulekPng(rozmer.sirka, rozmer.vyska,
                { text, styl: t.styl, pozice: t.pozice, ...doladeni(t), pismo: t.pismo || p.pismo || '' })
            };
          })
          .filter((x): x is { id: string; png: string } => !!x);
        const novy = await api.ig.videoRender(postId, trh, [...nalepky, ...titulky]);
        setP(novy);
      } catch (e: any) {
        toast(`${trh}: ${e.message}`, 'error');
        setPracuje('');
        return;
      }
    }
    setPracuje('');
    toast(`Hotovo — videa pro ${proTrhy.length} trh${proTrhy.length > 1 ? 'y' : ''} jsou přiložená k příspěvku.`);
  }, [p, postId, proTrhy, rozmer, toast, obrazky, nactiObrazek]);

  /* ---------- uložení na disk ---------- */

  /*
   * Ne všechno, co se sestříhá, jde na Instagram. Stejné video se hodí
   * do e-shopu, do newsletteru nebo ho chce člověk jen vidět dřív, než
   * se zveřejní. Bez tohohle by se muselo hledat v datech aplikace.
   */
  const ulozNaDisk = useCallback(async (trh: string) => {
    if (!postId) return;
    try {
      const kam = await api.ig.videoExport(postId, trh);
      if (kam) toast(jeIos() ? 'Hotovo.' : `Uloženo: ${kam.split('/').pop()}`);
    } catch (e: any) {
      toast(e.message, 'error');
    }
  }, [postId, toast]);

  const ulozVse = useCallback(async () => {
    if (!postId) return;
    try {
      const soubory = await api.ig.videoExportAll(postId);
      if (soubory.length && jeIos()) toast('Hotovo.');
      else if (soubory.length) {
        toast(`Uloženo ${soubory.length} ${soubory.length === 1 ? 'video' : 'videa'} do vybrané složky.`);
      }
    } catch (e: any) {
      toast(e.message, 'error');
    }
  }, [postId, toast]);

  /* ---------- zvuk k náhledu ---------- */

  /*
   * Na Macu se vrstvy pouští vedle sebe a hlasitost mění prohlížeč. V iOS
   * ji měnit neumí, takže si telefon nechá od systému smíchat hotový zvuk
   * a video je v náhledu potichu. Kde není co míchat, hraje přímo video.
   */
  const kdeRef = useRef(0);
  kdeRef.current = kde;
  const original = p ? hlasitostOriginalu(p, lang) : 1;
  const hudba = p?.hudba?.soubor ? p.hudba : null;
  const zteleso = zvuk.druh === 'soubor' ? zvuk.soubor ?? '' : '';
  const micha = jeIos() && !!p && klipy.length > 0
    && (!!hudba || !!zteleso || (original > 0 && original !== 1) || klipy.some(k => k.ticho));
  const klicMixu = micha ? JSON.stringify([klipy.map(k => [k.soubor, k.od, k.do, k.prechod, k.prechodDelka, k.ticho]), zvuk, hudba, original]) : '';
  const [mix, setMix] = useState({ klic: '', url: '' });
  useEffect(() => {
    if (!klicMixu || !p) return;
    let zive = true;
    const c = window.setTimeout(() => {
      api.ig.videoMix(p, lang).then(url => { if (zive) setMix({ klic: klicMixu, url }); }).catch((e: any) => toast(e.message, 'error'));
    }, 400);
    return () => { zive = false; window.clearTimeout(c); };
    // Jen když se změní zvuk; `p` se mění s každým písmenem titulku
  }, [klicMixu]);

  /* Hlasitost obou obrazů. Po každém překreslení: který záběr v nich je, se mění i během přehrávání */
  useEffect(() => {
    for (const slot of ['a', 'b'] as const) {
      const el = slot === 'a' ? vidA.current : vidB.current;
      if (!el) continue;
      const k = klipy.find(x => x.id === vElementu.current[slot]);
      el.muted = slot !== hlavniRef.current || original <= 0 || !!k?.ticho || (micha && rezim === 'osa');
      el.volume = Math.min(1, original);
    }
  });

  const osaHraje = hraje && rezim === 'osa';
  const spustStopu = useStopa(adresa, kdeRef);
  spustStopu('mix', osaHraje && micha && mix.klic === klicMixu ? mix.url : '', { hotovaAdresa: true });
  spustStopu('hlas', osaHraje && !jeIos() ? zteleso : '', { od: zvuk.od ?? 0, do: zvuk.do, hlasitost: zvuk.hlasitost ?? 1 });
  spustStopu('hudba', osaHraje && !jeIos() ? hudba?.soubor ?? '' : '', { od: hudba?.od ?? 0, hlasitost: hudba?.hlasitost ?? 1, dokola: true });

  /* ---------- hudba, hlasitost a galerie ---------- */

  const [galerie, setGalerie] = useState<VidGalerie[]>([]);
  useEffect(() => { api.ig.galerie().then(g => setGalerie(Array.isArray(g) ? g : [])).catch(() => { /* galerie je navíc */ }); }, []);

  const pridejDoGalerie = useCallback(async (druh: 'nalepka' | 'hudba'): Promise<VidGalerie | null> => {
    try {
      const mel = new Set(galerie.map(z => z.id));
      const v = await api.ig.galeriePridej(druh);
      setGalerie(v.galerie);
      if (v.potiz) toast(v.potiz, 'error');
      return v.galerie.find(z => z.druh === druh && !mel.has(z.id)) ?? null;
    } catch (e: any) { toast(e.message, 'error'); return null; }
  }, [galerie, toast]);

  const odeberZGalerie = useCallback((id: string) => {
    api.ig.galerieUprav(id, { smazano: true }).then(g => { setGalerie(g); setZnelky(zs => zs.filter(z => z.id !== id)); }).catch((e: any) => toast(e.message, 'error'));
  }, [toast]);

  const nastavHudbu = useCallback((z: VidGalerie | null) => {
    if (!p) return;
    // Pod řečí tiše, sama pod němým videem naplno
    uloz({ ...p, hudba: z && { soubor: z.soubor, nazev: z.nazev, zdrojDelka: z.delka, od: 0, hlasitost: p.hudba?.hlasitost ?? (original > 0 || zteleso ? 0.3 : 0.8) } });
  }, [p, uloz, original, zteleso]);
  const upravHudbu = useCallback((patch: Partial<VidHudba>) => { if (p?.hudba) uloz({ ...p, hudba: { ...p.hudba, ...patch } }); }, [p, uloz]);

  const nastavOriginal = useCallback((h: number) => {
    if (!p) return;
    const trh = p.trhy[lang] ?? {};
    if (zvuk.druh === 'soubor') uloz({ ...p, trhy: { ...p.trhy, [lang]: { ...trh, zvuk: { ...zvuk, podklad: h } } } });
    else uloz({ ...p, hlasitostVidea: h, trhy: zvuk.druh === 'ticho' ? { ...p.trhy, [lang]: { ...trh, zvuk: { ...zvuk, druh: 'original' } } } : p.trhy });
  }, [p, lang, zvuk, uloz]);

  /** Úvodní snímky videí v galerii, ať se vybírá očima, ne podle jména. */
  const [nahledyVidei, setNahledyVidei] = useState<Record<string, string>>({});
  const nactiNahledyVidei = useCallback(async () => {
    for (const z of znelky) {
      if (nahledyVidei[z.id] !== undefined) continue;
      const [obr] = await vytahni(z.soubor, [Math.min(1, z.delka / 2)]).catch(() => ['']);
      setNahledyVidei(x => ({ ...x, [z.id]: obr || '' }));
    }
  }, [znelky, nahledyVidei, vytahni]);

  const nastavKonec = useCallback((z: VidZnelka | null) => {
    zapisKlipy(vymenKonec(klipy, z && {
      id: crypto.randomUUID(), soubor: z.soubor, zdrojDelka: z.delka, od: 0, do: z.delka > 0 ? z.delka : 3, prechod: 'prolinacka', prechodDelka: 0.4
    }));
  }, [klipy, zapisKlipy]);
  const konec = zaverecne(klipy);

  const prechodVsude = useCallback((prechod: VidPrechod, prechodDelka: number) => {
    zapisKlipy(klipy.map((k, i) => (i ? { ...k, prechod, prechodDelka } : k)));
  }, [klipy, zapisKlipy]);

  /* ---------- samolepky ---------- */

  const pridejNalepku = useCallback((co: { emoji?: string; obrazek?: string }) => {
    if (!p) return null;
    const od = Math.max(0, Math.min(kde, Math.max(0, delka - 1)));
    const n: VidNalepka = { id: crypto.randomUUID(), od, do: Math.min(delka, od + 3), x: 0.5, y: 0.3, velikost: co.emoji ? 0.22 : 0.4, otoceni: 0, ...co };
    uloz({ ...p, nalepky: [...(p.nalepky ?? []), n] });
    return n;
  }, [p, kde, delka, uloz]);
  const upravNalepku = useCallback((id: string, patch: Partial<VidNalepka>) => {
    if (p) uloz({ ...p, nalepky: p.nalepky?.map(n => (n.id === id ? { ...n, ...patch } : n)) });
  }, [p, uloz]);
  const smazNalepku = useCallback((id: string) => { if (p) uloz({ ...p, nalepky: p.nalepky?.filter(n => n.id !== id) }); }, [p, uloz]);

  /* ---------- řezy podle náhledu ---------- */

  const vybranyKlip = klipy.find(k => k.id === vybrany) ?? null;
  const rez = useCallback((co: 'od' | 'do' | 'rozdelit') => {
    const k = klipy.find(x => x.id === vybrany);
    const el = elHlavni();
    if (!k || !el || rezim !== 'zaber') {
      toast('Posuň náhled na místo, kde se má střihnout.', 'error');
      return;
    }
    if (co === 'od') return upravKlip(k.id, { od: Math.min(el.currentTime, k.do - MIN_KLIP) });
    if (co === 'do') return upravKlip(k.id, { do: Math.max(el.currentTime, k.od + MIN_KLIP) });
    const novy = rozdel(klipy, klipy.indexOf(k), kdeZdroj, () => crypto.randomUUID());
    if (novy.length === klipy.length) {
      toast('Tady se rozdělit nedá — bylo by to moc blízko kraje.', 'error');
      return;
    }
    zapisKlipy(novy);
    toast('Záběr rozdělen na dva.');
  }, [klipy, vybrany, rezim, kdeZdroj, upravKlip, zapisKlipy, toast]);

  /** Přehraje jen to, co z vybraného záběru zůstane. */
  const prehrajVystrizek = useCallback(async (k: VidKlip) => {
    jenVystrizek.current = true;
    await doZaberu(k, k.od);
    setHraje(true);
    try { await elHlavni()?.play(); } catch { /* prohlížeč občas odmítne */ }
  }, [doZaberu]);

  /** Posune náhled ve zdroji vybraného záběru. */
  const skocVeZdroji = useCallback((kdy: number) => {
    const el = elHlavni();
    if (el && rezimRef.current === 'zaber') { el.currentTime = kdy; setKdeZdroj(kdy); }
  }, []);

  /** Posun záběru o jedno místo — na telefonu se nedá spoléhat na přetažení. */
  const presunKlip = useCallback((id: string, kam: -1 | 1) => {
    const i = klipy.findIndex(k => k.id === id);
    const j = i + kam;
    if (i < 0 || j < 0 || j >= klipy.length) return;
    const list = [...klipy];
    [list[i], list[j]] = [list[j], list[i]];
    list[0] = { ...list[0], prechod: 'zadny' };
    zapisKlipy(list);
  }, [klipy, zapisKlipy]);

  const spolecneKlipy = useCallback(() => {
    if (!p) return;
    /* Zvuk trhu zůstává — ruší se jen jiné záběry */
    const { klipy: _pryc, ...zbytek } = p.trhy[lang] ?? {};
    void _pryc;
    uloz({ ...p, trhy: { ...p.trhy, [lang]: zbytek } });
  }, [p, lang, uloz]);

  const vlastniKlipyTrhu = useCallback(() => {
    if (!p) return;
    uloz({ ...p, trhy: { ...p.trhy, [lang]: { ...(p.trhy[lang] ?? {}), klipy: p.klipy.map(k => ({ ...k, id: crypto.randomUUID() })) } } });
  }, [p, lang, uloz]);

  const nastavFormat = useCallback((format: VidFormat) => {
    if (p) uloz({ ...p, format });
  }, [p, uloz]);

  const nastavMrizku = useCallback((on: boolean) => {
    if (!p || !postId) return;
    setP({ ...p, doMrizky: on });
    api.ig.videoFeed(postId, on).then(setP).catch((err: any) => toast(err.message, 'error'));
  }, [p, postId, toast]);

  const nahrajPismo = useCallback(async () => {
    try {
      const list = await api.ig.fontAdd();
      const bezpecny = Array.isArray(list) ? list : [];
      setPisma(bezpecny);
      const novy = bezpecny.find(f => f.vlastni);
      if (novy && p) uloz({ ...p, pismo: novy.nazev });
    } catch (e: any) { toast(e.message, 'error'); }
  }, [p, uloz, toast]);

  /** Trhy, kterým chybí překlad aspoň jednoho titulku. */
  const neprelozene = p ? trhy.filter(t => t.lang !== p.zdroj)
    .filter(t => p.titulky.some(x => !textTitulku(x, t.lang, '').trim())).map(t => t.lang) : [];

  return {
    p, uloz, trhy, lang, setLang, klipy, vlastniKlipy, rozvrzeni, delka, rozmer, zvuk,
    vybrany, setVybrany, vybranyKlip, rezim, setRezim, doZaberu, kde, kdeZdroj, skoc, skocVeZdroji, hraje, prehraj, prehrajVystrizek,
    vidA, vidB, zavoj, platno, obal, hlavni, velikostNahledu, setVelikostNahledu,
    galerie, pridejDoGalerie, odeberZGalerie, nastavHudbu, upravHudbu, original, nastavOriginal, nahledyVidei, nactiNahledyVidei, nastavKonec, konec, prechodVsude,
    obrazky, nactiObrazek, pridejNalepku, upravNalepku, smazNalepku,
    pridejKlipy, smazKlip, upravKlip, presunKlip, rez, spolecneKlipy, vlastniKlipyTrhu, tahany, nad, setNad, pust,
    strihRef, strih, zacniStrih, behemStrihu, konecStrihu, snimky, zdrojSnimky, koncovky, snimekV, najeto, setNajeto,
    znelky, setZnelky, znelkyOtevrene, setZnelkyOtevrene, pridejZnelku, prechodMenu, setPrechodMenu,
    pridejTitulek, upravTitulek, textTitulku2, naTitulek, smazTitulek, podrobne, setPodrobne, osaRef, zacniTah, behemTahu, konecTahu,
    pisma, nactiPismo, nahrajPismo, zapisZvuk, vyberZvuk, nahrava, zacniNahravat, dokonciNahravani,
    ffmpeg, prubeh, pracuje, proTrhy, setProTrhy, neprelozene, prelozit, vykreslit, ulozNaDisk, ulozVse, nastavFormat, nastavMrizku
  };
}

/**
 * Zvuk vedle obrazu. Přehrává se od místa, kde video zrovna je; změna
 * hlasitosti ho nepřeruší.
 */
function useStopa(adresa: (soubor: string) => Promise<string>, kdeRef: React.MutableRefObject<number>) {
  const prehravace = useRef<Record<string, HTMLAudioElement>>({});
  useEffect(() => () => { for (const el of Object.values(prehravace.current)) el.pause(); }, []);
  return (jmeno: 'mix' | 'hlas' | 'hudba', soubor: string, v: { od?: number; do?: number; hlasitost?: number; dokola?: boolean; hotovaAdresa?: boolean }) => {
    useEffect(() => {
      if (!soubor) return;
      let zive = true;
      const el = prehravace.current[jmeno] ??= new Audio();
      void (async () => {
        const url = v.hotovaAdresa ? soubor : await adresa(soubor);
        if (!zive) return;
        if (el.src !== url) {
          el.src = url;
          await new Promise(ok => { el.onloadedmetadata = ok; window.setTimeout(() => ok(null), 3000); });
          if (!zive) return;
        }
        el.loop = !!v.dokola;
        const misto = (v.od ?? 0) + kdeRef.current;
        if (!v.dokola && v.do && misto >= v.do) return;
        el.currentTime = v.dokola && el.duration > 0 ? misto % el.duration : misto;
        try { await el.play(); } catch { /* bez zvuku jde náhled dál */ }
      })();
      return () => { zive = false; el.pause(); };
    }, [soubor, v.od, v.do]);
    useEffect(() => { const el = prehravace.current[jmeno]; if (el) el.volume = Math.max(0, Math.min(1, v.hlasitost ?? 1)); });
  };
}

export type Strih = ReturnType<typeof useStrih>;
