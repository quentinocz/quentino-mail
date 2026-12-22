/**
 * Zavaděč kabiny — to jediné, co se vkládá do šablony e-shopu.
 *
 * ## Proč je kabina rozdělená na dva kusy
 *
 * Celá kabina má po odmazání komentářů kolem čtyřiceti kilobajtů. Kdyby
 * se vložila do šablony, nesla by si ji **každá stránka e-shopu**, včetně
 * těch, kde nikdo kabinu neotevře — a tedy i stránka, kterou si měří
 * Google. Zadání znělo, že to nesmí brzdit načítání ani zhoršit hodnocení.
 *
 * V šabloně je proto jen tohle: pár kilobajtů, které umí tři věci —
 * přidat tlačítka, poznat minimalizovanou kabinu a na kliknutí dotáhnout
 * zbytek. Dokud zákazník neklikne, nestáhne se nic.
 *
 * ## Proč se tlačítka přidávají až po načtení
 *
 * Do stránky se sahá v `requestIdleCallback`, tedy až když prohlížeč
 * nemá co dělat. Vyhledávač vidí stránku, jaká byla; zákazník vidí
 * tlačítko dřív, než stihne dočíst popis. A protože výpis produktů se
 * dotahuje po částech (tlačítko „DALŠÍ"), hlídá se i přírůstek — jinak
 * by druhá dvacítka produktů tlačítko neměla.
 *
 * ## Proč se produkt čte ze stránky a ne z našich dat
 *
 * Zákazník kliká u produktu, který právě vidí. Jeho adresu a číslo má
 * stránka u sebe — v kartě jako `data-product-id` a `data-href`,
 * v detailu ve skrytých polích formuláře košíku. Tím se produkt najde
 * v našem seznamu a tím se taky dá vložit do košíku i s velikostí, což
 * samotná adresa neumí.
 *
 * ## Pozor při úpravách
 *
 * Text je `String.raw`: nesmí v něm být zpětný apostrof ani dolar se
 * složenou závorkou. Řetězce se spojují plusem.
 */

const SKRIPT_MARK = '__QUENTINO_KABINA_SKRIPT__';
const VYBER_MARK = '"__QUENTINO_KABINA_VYBER__"';

/**
 * Kde na stránce e-shopu co je.
 *
 * Výchozí hodnoty jsou odečtené z quentino.cz (šablona Upgates): karta
 * ve výpisu je `article.card-item` s `data-product-id` a `data-href`,
 * obrázek v ní je odkaz `a.p-i-media`, a v detailu je formulář
 * `form#frm-productForm` se skrytým `product_id` a tlačítkem
 * `.AddToCartButton`. Kdyby se šablona změnila, přepíše se to
 * v nastavení aplikace a skript v šabloně zůstane, jak je.
 */
export interface KabinaVyber {
  /** Kam v detailu produktu vedle tlačítka do košíku. */
  detail: string[];
  /** Karta produktu ve výpisu. */
  karta: string[];
  /** Obrázek v kartě — nad něj se dává decentní tlačítko. */
  kartaObrazek: string[];
  /** Kde na stránce jsou související produkty. */
  souvisejici: string[];
}

export const VYCHOZI_VYBER: KabinaVyber = {
  detail: [
    'form#frm-productForm .pd-add-to-cart .AddToCart',
    '.pd-add-to-cart .AddToCart',
    '.pd-order-buttons .AddToCart',
    'form .AddToCartButton'
  ],
  karta: [
    'article.card-item[data-product-id]',
    '.card-item[data-product-id]',
    '[data-product-id].p-i'
  ],
  kartaObrazek: ['a.p-i-media', '.p-i-media'],
  souvisejici: [
    '#snippet--relatedProducts',
    '.pd-related',
    '.products-related',
    '.RelatedProducts'
  ]
};

const TEMPLATE = String.raw`
<script>
/* Quentino — zkušební kabina, zavaděč. Celá kabina se stáhne až na kliknutí. */
(function () {
  "use strict";
  if (window.__quentinoKabinaZavadec) return;
  window.__quentinoKabinaZavadec = true;

  var SKRIPT = "__QUENTINO_KABINA_SKRIPT__";
  var VYBER = "__QUENTINO_KABINA_VYBER__";
  var STAV_KLIC = "quentino-kabina-stav";

  /* --------------------------------------------------------- jazyk */

  function jazyk() {
    var kod = (document.documentElement.getAttribute("lang") || "").toLowerCase();
    var host = location.hostname.toLowerCase();
    if (kod.indexOf("cs") === 0 || kod.indexOf("cz") === 0) return "cz";
    if (kod.indexOf("sk") === 0) return "sk";
    if (host.indexOf(".cz") > 0) return "cz";
    if (host.indexOf(".sk") > 0) return "sk";
    return "en";
  }

  var SLOVA = {
    /*
     * Patrik (5. 12.): lepší popis tlačítka. „Vyzkoušet" sliboval zkoušení
     * zboží (zaslání na zkoušku); „Zobrazit na modelu" říká přesně, co se
     * stane — kus se ukáže na postavě a jde k němu přidat další.
     */
    cz: { zkusit: "Zobrazit na modelu", karta: "Zobrazit na modelu", kartaKratce: "Na modelu", kabina: "Zkušební kabina",
      kusy: ["kus", "kusy", "kusů", "na modelu"] },
    sk: { zkusit: "Zobraziť na modeli", karta: "Zobraziť na modeli", kartaKratce: "Na modeli", kabina: "Skúšobná kabína",
      kusy: ["kus", "kusy", "kusov", "na modeli"] },
    en: { zkusit: "See it on a model", karta: "See it on a model", kartaKratce: "On a model", kabina: "Fitting room",
      kusy: ["item", "items", "items", "on the model"] }
  };
  var JAZYK = jazyk();
  function slovo(klic) { return (SLOVA[JAZYK] || SLOVA.cz)[klic] || SLOVA.cz[klic]; }

  /* ------------------------------------------------- dotažení kabiny */

  var nacitam = null;

  function nactiKabinu() {
    if (window.quentinoKabina) return Promise.resolve(window.quentinoKabina);
    if (nacitam) return nacitam;
    nacitam = new Promise(function (hotovo, chyba) {
      var s = document.createElement("script");
      s.src = SKRIPT;
      s.async = true;
      s.onload = function () {
        if (window.quentinoKabina) hotovo(window.quentinoKabina);
        else chyba(new Error("kabina se nenačetla"));
      };
      s.onerror = function () { nacitam = null; chyba(new Error("kabina se nenačetla")); };
      document.head.appendChild(s);
    });
    return nacitam;
  }

  /*
   * Čekání se ukazuje na tlačítku, na které se kliklo.
   *
   * Kabina se stahuje po kliknutí, takže mezi kliknutím a oknem je
   * zlomek sekundy až dvě na pomalém mobilu. Bez odezvy to vypadá, že
   * tlačítko nefunguje, a zákazník klikne ještě dvakrát.
   */
  function sCekanim(tlacitko, co) {
    if (tlacitko) tlacitko.setAttribute("data-qkb-ceka", "1");
    return co().then(function (k) {
      if (tlacitko) tlacitko.removeAttribute("data-qkb-ceka");
      return k;
    }).catch(function (e) {
      if (tlacitko) tlacitko.removeAttribute("data-qkb-ceka");
      throw e;
    });
  }

  function otevri(produkt, tlacitko) {
    sCekanim(tlacitko, nactiKabinu).then(function (k) {
      if (produkt) k.pridej(produkt);
      /* Z bubliny: kabina se z ní rozvine (vidět, odkud přišla) */
      else k.otevri(null, tlacitko && String(tlacitko.className || "").indexOf("qkbz-bublina") >= 0 ? tlacitko : null);
    }).catch(function () {
      /* Když se kabina nestáhne, zákazník nemá zůstat u ničeho:
         u produktu je pořád jeho stránka a ta funguje bez nás */
      if (produkt && produkt.url) location.href = produkt.url;
    });
  }

  /* ------------------------------------------------ čtení ze stránky */

  function prvni(seznam, kde) {
    for (var i = 0; i < seznam.length; i++) {
      var found = (kde || document).querySelector(seznam[i]);
      if (found) return found;
    }
    return null;
  }

  function text(el) { return el ? String(el.textContent || "").replace(/\s+/g, " ").trim() : ""; }

  function naplno(url) {
    if (!url) return "";
    try { return new URL(url, location.href).href; } catch (e) { return url; }
  }

  /** Produkt z karty ve výpisu. */
  function zKarty(karta) {
    var odkaz = karta.getAttribute("data-href") || "";
    if (!odkaz) {
      var a = karta.querySelector("a[href]");
      odkaz = a ? a.getAttribute("href") || "" : "";
    }
    var obrazek = karta.querySelector("img");
    return {
      id: karta.getAttribute("data-product-id") || "",
      url: naplno(odkaz || ""),
      nazev: text(karta.querySelector(".p-i-header")) || text(karta.querySelector("h4, h3, h2")),
      cena: text(karta.querySelector(".price-main")),
      obrazek: obrazek ? obrazek.getAttribute("src") || "" : ""
    };
  }

  /** Produkt z detailu — i s číslem, které potřebuje košík. */
  function zDetailu() {
    var id = document.querySelector("input[name='product_id']");
    if (!id || !id.value) return null;
    var obrazek = document.querySelector(".pd-gallery img, .p-detail img, main img");
    return {
      id: id.value,
      url: naplno(location.pathname),
      nazev: text(document.querySelector("h1")),
      cena: text(prvni([".pd-prices .price-main", ".price-main"])),
      obrazek: obrazek ? obrazek.getAttribute("src") || "" : "",
      /* Prázdné pole znamená „produkt bez variant"; s variantami je
         v něm id té vybrané a vložení do košíku se bez něj netrefí */
      optionSet: (document.querySelector("input[name='option_set_id']") || {}).value || ""
    };
  }

  /**
   * Související produkty — nabídka „co k tomu" uvnitř kabiny.
   *
   * Nebere se z našich dat, ale ze stránky: e-shop už jednou rozhodl,
   * co k tomuhle produktu patří, a to rozhodnutí je lepší než barevná
   * blízkost. Když na stránce nic takového není, kabina si vystačí se
   * svým poradcem.
   */
  function souvisejici() {
    var kde = prvni(VYBER.souvisejici);
    if (!kde) return [];
    var karty = [];
    for (var i = 0; i < VYBER.karta.length && karty.length === 0; i++) {
      karty = [].slice.call(kde.querySelectorAll(VYBER.karta[i]));
    }
    return karty.slice(0, 12).map(zKarty).filter(function (p) { return !!p.url; });
  }

  /* --------------------------------------------------------- tlačítka */

  /*
   * Vlastní předpona tříd. Kabina má svoje .qkb-*, zavaděč .qkbz-* —
   * a jsou na stránce obě naráz. Když se obojí jmenovalo stejně, stylovala
   * se karta produktu v kabině jako tlačítko nad obrázkem ve výpisu.
   */
  var STYL = "[data-qkb-ceka]{opacity:.6;pointer-events:none}"
    + ".qkbz-vlozit{display:inline-flex;align-items:center;justify-content:center;gap:7px;"
    + "width:100%;margin-top:8px;padding:11px 14px;border-radius:9px;cursor:pointer;"
    + "border:1px solid currentColor;background:transparent;color:inherit;"
    + "font:inherit;font-size:15px;line-height:1.2;text-align:center}"
    + ".qkbz-vlozit:hover{background:rgba(0,0,0,.05)}"
    + ".qkbz-obal{position:relative;z-index:5;display:block;width:100%}"
    + ".qkbz-karta{position:absolute;right:8px;bottom:8px;z-index:30;display:inline-flex;"
    + "align-items:center;gap:6px;max-width:calc(100% - 16px);padding:7px 10px;border:0;"
    + "border-radius:999px;background:rgba(255,255,255,.94);color:#18181b;cursor:pointer;"
    + "font:inherit;font-size:12px;font-weight:600;line-height:1;box-shadow:0 1px 6px rgba(0,0,0,.18);transition:background .15s,color .15s}"
    /* Vidět pořád, ne až po najetí myší (Patrik, 5. 12.) — najetí jen zvýrazní */
    + ".qkbz-obal:hover .qkbz-karta,.qkbz-karta:hover,.qkbz-karta:focus-visible{background:#18181b;color:#fff}"
    + ".qkbz-karta span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}"
    /*
     * Na dotyku (Patrik, 5. 12.): samotný panáček bez textu nikdo
     * nepoznal. Teď je to malý oválek „Vyzkoušet" — srozumitelný na první
     * pohled, ale do obrázku nezasahuje víc než štítek slevy.
     */
    + "@media (hover:none){.qkbz-karta{opacity:1;transform:none;right:6px;bottom:6px;padding:6px 9px 6px 7px;"
    + "font-size:11.5px;font-weight:600;gap:4px;box-shadow:0 1px 4px rgba(0,0,0,.2)}"
    + ".qkbz-karta svg{width:13px;height:13px}}"
    /*
     * Minimalizovaná kabina (Patrik, 22. 12., varianta F): v bublině je
     * zákazníkův vzhled — kulatý výřez hlavy a krku s doplňkem, který si
     * kabina uložila při zavření. Na PC tmavý oválek s náhledem, „Zkušební
     * kabina" a počtem kusů; bez náhledu (starší stav) je v kolečku panáček.
     */
    + ".qkbz-bublina{position:fixed;left:14px;bottom:14px;z-index:99998;display:flex;align-items:center;gap:10px;"
    + "padding:5px 18px 5px 5px;border:0;border-radius:99px;background:#18181b;color:#fff;cursor:pointer;"
    + "font:inherit;font-size:14px;line-height:1.2;text-align:left;box-shadow:0 6px 20px rgba(0,0,0,.28)}"
    + "html[data-qkb-otevreno] .qkbz-bublina{display:none}"
    + ".qkbz-tvar{position:relative;display:grid;place-items:center;width:42px;height:42px;"
    + "border-radius:50%;background:#f1f1f3 center/cover;color:#3f3f46;box-shadow:0 0 0 2px #fff}"
    + ".qkbz-bublina small{display:block;font-size:12.5px;color:#a1a1aa}"
    + ".qkbz-bublina b{display:none;position:absolute;top:-6px;right:-8px;min-width:9px;height:17px;padding:0 4px;"
    + "border-radius:99px;background:#fff;color:#18181b;font-size:10.5px;line-height:17px;"
    + "text-align:center;box-shadow:0 0 0 2px #18181b}"
    /*
     * Na mobilu (Patrik, 5. 12.: „na mobilu je už víc plovoucích
     * tlačítek, aby to nebylo přeplácané"; 22. 12.: „bojím se, že na
     * mobilu bude zabírat moc místa") je to malý jazýček u levého okraje:
     * jen kulatý náhled s počtem kusů, bez textu. Je nižší než dřívější
     * jazýček s panáčkem a zabírá méně plochy.
     */
    + "@media (max-width:719px){.qkbz-bublina{left:0;bottom:118px;padding:5px 8px 5px 6px;border-radius:0 99px 99px 0}"
    + ".qkbz-tvar{width:34px;height:34px}.qkbz-bublina span+span{display:none}.qkbz-bublina b{display:block}}"
    + "@media print{.qkbz-vlozit,.qkbz-karta,.qkbz-bublina{display:none}}";

  var stylVlozen = false;
  function styl() {
    if (stylVlozen) return;
    stylVlozen = true;
    var s = document.createElement("style");
    s.setAttribute("data-qkb", "styl");
    s.textContent = STYL;
    document.head.appendChild(s);
  }

  /* Panáček — jedna ikona pro všechna tlačítka, ať se nestahuje obrázek */
  var IKONA = "<svg width='16' height='16' viewBox='0 0 16 16' aria-hidden='true' focusable='false'>"
    + "<circle cx='8' cy='2.6' r='2' fill='currentColor'></circle>"
    + "<path d='M3.4 7.2c0-1.5 2-2.4 4.6-2.4s4.6.9 4.6 2.4l-.6 3h-1.5l-.4 5.1H5.3L4.9 10.2H3.4z'"
    + " fill='currentColor'></path></svg>";

  function tlacitko(trida, popis, text) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = trida;
    b.setAttribute("data-qkb", "1");
    b.setAttribute("title", popis);
    b.setAttribute("aria-label", popis);
    b.innerHTML = IKONA + "<span></span>";
    b.lastChild.textContent = text || "";
    return b;
  }

  function doDetailu() {
    var produkt = zDetailu();
    if (!produkt) return;
    var kam = prvni(VYBER.detail);
    if (!kam || kam.querySelector("[data-qkb]")) return;
    styl();
    var b = tlacitko("qkbz-vlozit", slovo("zkusit"), slovo("zkusit"));
    b.__qkbAkce = function () {
      produkt.souvisejici = souvisejici();
      otevri(produkt, b);
    };
    kam.appendChild(b);
  }

  /**
   * Tlačítko do karty ve výpisu.
   *
   * Karta je celá klikací a obrázek v ní je odkaz, takže tlačítko
   * **nemůže** být v tom odkazu — kliknutí by odešlo na produkt.
   * Obrázek se proto obalí a tlačítko leží nad ním.
   */
  function doKarty(karta) {
    if (karta.getAttribute("data-qkb-hotovo")) return;
    var obrazek = prvni(VYBER.kartaObrazek, karta);
    if (!obrazek) return;
    var produkt = zKarty(karta);
    if (!produkt.url) return;
    karta.setAttribute("data-qkb-hotovo", "1");
    styl();
    var obal = obrazek.parentNode;
    if (!obal || String(obal.className || "").indexOf("qkbz-obal") < 0) {
      obal = document.createElement("div");
      obal.className = "qkbz-obal";
      obrazek.parentNode.insertBefore(obal, obrazek);
      obal.appendChild(obrazek);
    }
    /* Na dotyku kratší text — oválek nesmí zakrýt půl obrázku */
    var dotyk = !!(window.matchMedia && window.matchMedia("(hover:none)").matches);
    var b = tlacitko("qkbz-karta", slovo("karta"), dotyk ? slovo("kartaKratce") : slovo("karta"));
    b.__qkbAkce = function () { otevri(produkt, b); };
    obal.appendChild(b);
  }

  function doVypisu() {
    for (var i = 0; i < VYBER.karta.length; i++) {
      var karty = document.querySelectorAll(VYBER.karta[i]);
      for (var j = 0; j < karty.length; j++) doKarty(karty[j]);
      if (karty.length) return;
    }
  }

  /* --------------------------------------------- minimalizovaná kabina */

  function stav() {
    try {
      var raw = localStorage.getItem(STAV_KLIC);
      if (!raw) return null;
      var s = JSON.parse(raw);
      return s && s.kusu > 0 ? s : null;
    } catch (e) { return null; }
  }

  var bublinaEl = null;
  function bublina() {
    var s = stav();
    if (!s) {
      if (bublinaEl && bublinaEl.parentNode) bublinaEl.parentNode.removeChild(bublinaEl);
      bublinaEl = null;
      return;
    }
    if (!bublinaEl) {
      styl();
      bublinaEl = document.createElement("button");
      bublinaEl.type = "button";
      bublinaEl.className = "qkbz-bublina";
      bublinaEl.setAttribute("data-qkb", "1");
      bublinaEl.innerHTML = "<span class='qkbz-tvar'></span><span><strong></strong><small></small></span>";
      bublinaEl.querySelector("strong").textContent = slovo("kabina");
      bublinaEl.__qkbAkce = function () { otevri(null, bublinaEl); };
      document.body.appendChild(bublinaEl);
    }
    /* „1 kus na modelu", „3 kusy…", „5 kusů…" */
    var n = Math.max(1, s.kusu | 0);
    var t = slovo("kusy");
    var popis = n + " " + t[n < 2 ? 0 : n < 5 && JAZYK != "en" ? 1 : 2] + " " + t[3];
    /* Náhled vzhledu uložila kabina; do stylu jde jen malý obrázek v data: adrese, nic jiného */
    var nahled = /^data:image\/jpeg;base64,[\w+\/=]+$/.test(s.nahled) ? s.nahled : "";
    var tvar = bublinaEl.firstChild;
    tvar.style.backgroundImage = nahled ? "url(" + nahled + ")" : "";
    tvar.innerHTML = (nahled ? "" : IKONA) + "<b>" + n + "</b>";
    bublinaEl.querySelector("small").textContent = popis;
    bublinaEl.setAttribute("aria-label", slovo("kabina") + ", " + popis);
  }

  /*
   * Kabina si po zavření uloží, co v ní zákazník nechal, a zavaděč to
   * na každé další stránce ukáže jako bublinu. Proto to umí i zavaděč:
   * bublina musí být i tam, kde se kabina ještě nestáhla.
   */
  window.addEventListener("storage", function (e) {
    if (e.key === STAV_KLIC) bublina();
  });
  window.__quentinoKabinaStav = bublina;

  /* ------------------------------------------------------------ start */

  function zacni() {
    /*
     * Odkaz na vzhled (sdílený, nebo z e-mailu) a odkaz na odhlášení
     * připomínek potřebují kabinu hned — sama se pak otevře. Dřív se
     * kabina stáhla až po kliknutí, takže sdílený odkaz otevřel jen
     * stránku bez vzhledu.
     */
    if (/[?&](kabina|kabina_odhlasit)=/.test(location.search)) {
      nactiKabinu().catch(function () { /* nic */ });
    }
    try { doDetailu(); } catch (e) { /* tlačítko navíc nesmí rozbít stránku */ }
    try { doVypisu(); } catch (e) { /* totéž ve výpisu */ }
    try { bublina(); } catch (e) { /* ani bublina */ }
    /*
     * Výpis se dotahuje po částech a filtry překreslují celé bloky, takže
     * jednorázové projití nestačí. Hlídá se přírůstek, ale ne hned:
     * během dotažení dvaceti karet přijde dvacet změn a dvacetkrát
     * projít stránku je zdržení, které se na mobilu pozná.
     */
    if (!window.MutationObserver) return;
    var cekani = null;
    new MutationObserver(function () {
      if (cekani) return;
      cekani = setTimeout(function () {
        cekani = null;
        try { doVypisu(); } catch (e) { /* nic */ }
        /*
         * I detail: při přepnutí velikosti si e-shop překreslí celý blok
         * s košíkem a naše tlačítko z něj zmizí. Je to levné — jakmile
         * tam tlačítko je, funkce hned skončí.
         */
        try { doDetailu(); } catch (e) { /* nic */ }
      }, 250);
    }).observe(document.body, { childList: true, subtree: true });
  }

  function poKlidu() {
    if (window.requestIdleCallback) requestIdleCallback(zacni, { timeout: 2500 });
    else setTimeout(zacni, 600);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", poKlidu);
  } else {
    poKlidu();
  }

  /*
   * Kliknutí na naše tlačítko se chytá **úplně první**, na okně ve fázi
   * zachycení. Patrik (23. 11.): tlačítko „Try on model" ve výpisu
   * otevřelo místo kabiny produkt. Šablona e-shopu má na kartě vlastní
   * obsluhu (celá karta je odkaz) a ta se ke kliknutí dostala dřív, než
   * ho naše tlačítko stihlo zastavit. Tady ho nikdo jiný nedostane —
   * ani stisk a puštění prstu, podle kterých některé šablony otevírají
   * produkt na mobilu.
   */
  function naseTlacitko(e) {
    var cil = e.target;
    while (cil && cil !== document && cil !== window) {
      if (cil.__qkbAkce) return cil;
      cil = cil.parentNode;
    }
    return null;
  }
  var predKliknutim = ["pointerdown", "pointerup", "mousedown", "mouseup", "touchstart", "touchend"];
  for (var ip = 0; ip < predKliknutim.length; ip++) {
    window.addEventListener(predKliknutim[ip], function (e) {
      if (naseTlacitko(e)) e.stopPropagation();
    }, { capture: true, passive: true });
  }
  window.addEventListener("click", function (e) {
    var b = naseTlacitko(e);
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    b.__qkbAkce(e);
  }, true);

  /* Ruční tlačítko kdekoli v šabloně: data-quentino-kabina */
  document.addEventListener("click", function (e) {
    var cil = e.target;
    while (cil && cil !== document.body) {
      if (cil.getAttribute && (cil.getAttribute("data-quentino-kabina") !== null
        || String(cil.className || "").indexOf("quentino-kabina") >= 0)) {
        e.preventDefault();
        var predvolba = cil.getAttribute("data-quentino-vzhled");
        nactiKabinu().then(function (k) { k.otevri(predvolba || null); }).catch(function () { /* nic */ });
        return;
      }
      cil = cil.parentNode;
    }
  }, false);
})();
</script>
`;

export interface KabinaLoaderVstup {
  /** Adresa souboru s kabinou. */
  skript: string;
  /** Přepsané části výběru — co se v šabloně jmenuje jinak. */
  vyber?: Partial<KabinaVyber>;
}

/** Komentáře a odsazení pryč — pole pro skript v administraci má strop. */
export function bezKomentaru(text: string): string {
  const out: string[] = [];
  let vBloku = false;
  for (const radek of text.split('\n')) {
    const orez = radek.trim();
    if (vBloku) {
      if (orez.includes('*/')) vBloku = false;
      continue;
    }
    if (orez.startsWith('/*')) {
      if (!orez.includes('*/')) vBloku = true;
      continue;
    }
    if (orez.startsWith('//')) continue;
    if (!orez) continue;
    out.push(orez);
  }
  return out.join('\n');
}

/*
 * Zavaděč nese každá stránka e-shopu, a proto se po odstranění
 * komentářů ještě zhustí (pod 12 000 znaků, viz preview-okna):
 *   1. sousední řetězce spojené „+" na začátku řádku se slijí do jednoho
 *      (styl a ikona jsou ve zdroji rozepsané po řádcích) — řetězce ani
 *      regulární výrazy v zavaděči přes řádek nepřecházejí;
 *   2. `bezMezer` projde kód po znacích a řetězce, regulární výrazy
 *      a jejich obsah nechá být. Zahodí poznámky a mezery, které nedělí
 *      dvě slova (`return x`, `else if`) ani dva stejné znaménka
 *      (`a - -b`, `/ /`). Konec řádku zahodí jen za „;", „{", „,"
 *      nebo před „}", „)", „]" — tam nerozhoduje o konci příkazu.
 * Že se kód nezměnil, hlídá zkusebna-test: strom programu před a po
 * zhuštění musí vyjít stejně.
 */
export function slijRetezce(text: string): string {
  return text.replace(/"\n\+ "/g, '');
}

function jeSlovo(c: string): boolean {
  return /[A-Za-z0-9_$]/.test(c) || c > '\u007f';
}

export function bezMezer(js: string): string {
  let out = '';
  let i = 0;
  const n = js.length;
  /* Lomítko je regulární výraz po operátoru nebo závorce, ne po hodnotě */
  const regexMuze = (): boolean => {
    const t = out.replace(/\s+$/, '');
    const p = t.slice(-1);
    if (!p) return true;
    if (/[(,=:[!&|?{};+\-*%<>~^]/.test(p)) return true;
    return /(^|[^A-Za-z0-9_$])(return|typeof|case|do|else|in|of|void|delete|instanceof|new|throw)$/.test(t);
  };
  while (i < n) {
    const c = js[i];
    const d = js[i + 1] || '';
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && js[j] !== c && js[j] !== '\n') j += js[j] === '\\' ? 2 : 1;
      out += js.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    if (c === '/' && d === '*') {
      const konec = js.indexOf('*/', i + 2);
      i = konec < 0 ? n : konec + 2;
      continue;
    }
    if (c === '/' && d === '/') {
      while (i < n && js[i] !== '\n') i++;
      continue;
    }
    if (c === '/' && regexMuze()) {
      let j = i + 1;
      let trida = false;
      while (j < n && js[j] !== '\n') {
        const z = js[j];
        if (z === '\\') { j += 2; continue; }
        if (z === '[') trida = true;
        else if (z === ']') trida = false;
        else if (z === '/' && !trida) break;
        j++;
      }
      j++;
      while (j < n && /[a-z]/i.test(js[j])) j++;
      out += js.slice(i, j);
      i = j;
      continue;
    }
    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      let j = i;
      let radek = false;
      while (j < n && /\s/.test(js[j])) { if (js[j] === '\n') radek = true; j++; }
      const a = out.slice(-1);
      const b = js[j] || '';
      if (radek && !/[;{,]/.test(a) && !/[})\]]/.test(b)) out += '\n';
      else if ((jeSlovo(a) && jeSlovo(b)) || (a === b && /[+\-/]/.test(a))) out += ' ';
      i = j;
      continue;
    }
    out += c;
    i++;
  }
  return out;
}

export function zhustit(text: string): string {
  /* Jen kód mezi <script> a </script>; značky kolem zůstanou */
  return text.replace(/(<script>)([\s\S]*)(<\/script>)/, (_c, a: string, js: string, b: string) =>
    a + '\n' + bezMezer(slijRetezce(js)).trim() + '\n' + b);
}

export function kabinaLoader(vstup: KabinaLoaderVstup): string {
  const vyber: KabinaVyber = {
    detail: vstup.vyber?.detail?.length ? vstup.vyber.detail : VYCHOZI_VYBER.detail,
    karta: vstup.vyber?.karta?.length ? vstup.vyber.karta : VYCHOZI_VYBER.karta,
    kartaObrazek: vstup.vyber?.kartaObrazek?.length ? vstup.vyber.kartaObrazek : VYCHOZI_VYBER.kartaObrazek,
    souvisejici: vstup.vyber?.souvisejici?.length ? vstup.vyber.souvisejici : VYCHOZI_VYBER.souvisejici
  };
  return zhustit(bezKomentaru(TEMPLATE))
    .split(VYBER_MARK).join(JSON.stringify(vyber))
    .split(SKRIPT_MARK).join(String(vstup.skript ?? '').trim())
    .trim();
}

export const __test = { SKRIPT_MARK, VYBER_MARK, TEMPLATE, bezKomentaru, slijRetezce, bezMezer, zhustit };
