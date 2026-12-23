/**
 * SEO a strukturovaná data článků — deterministicky, ne modelem.
 *
 * Patrik (18. 12.): „zkontroluj, že se do článků v rámci HTML zapisují
 * všechny možné markupy a metadata, která můžou ocenit Google boti, případně
 * AI". Doteď JSON-LD na konci článku psal model podle pokynu. Jenže model
 * nezná dnešní datum („datePublished = dnes" bylo pokaždé jiné a špatné),
 * nezná adresu, na které článek bude, a otázky v FAQ schématu se nemusely
 * shodovat s tím, co je v textu vidět — což Google bere jako chybu.
 *
 * Teď se to skládá tady, při exportu, z dat, která aplikace zná jistě:
 *
 *   - **BlogPosting** — nadpis, popis, adresa, obrázky, data vydání a úpravy,
 *     jazyk, počet slov, klíčová slova, vydavatel; produkty z textu jako
 *     zmínky (`mentions`), aby AI věděla, o čem článek je,
 *   - **FAQPage** — otázky a odpovědi vytažené z viditelného textu,
 *   - **BreadcrumbList** — e-shop › článek,
 *   - **id u nadpisů** — odkazy na kapitoly („Přejít na…" ve výsledcích),
 *   - **obrázky** — `alt`, líné načítání, asynchronní dekódování,
 *   - **obsah** s odkazy na kapitoly (volitelně, u delších článků).
 *
 * Modul je čistý — bez databáze a Electronu — aby šel vyzkoušet v testu.
 */

export interface FaqPolozka {
  otazka: string;
  odpoved: string;
}

export interface SeoKontext {
  lang: string;
  /** Adresa článku na e-shopu */
  url: string;
  /** Kořen e-shopu daného trhu */
  domena: string;
  nazev: string;
  /** Meta description, jinak krátký popis */
  popis: string;
  /** Titulní (listingový) obrázek */
  obalka?: string;
  vytvoreno?: string;
  zmeneno?: string;
  klicovaSlova?: string[];
  vydavatel?: { nazev: string; logo?: string };
  /**
   * Autor článku (člověk). Vyhledávače i AI váží, kdo radí — článek pod
   * jménem člověka z oboru má víc důvěry než „Organizace".
   */
  autor?: { jmeno: string; role?: string; url?: string };
  /** Odkazy na produkty v textu — název a adresa */
  produkty?: { nazev: string; url: string; obrazek?: string }[];
  /** Vložit obsah s odkazy na kapitoly */
  obsah?: boolean;
}

/* ---------- pomůcky ---------- */

/** Viditelný text úryvku HTML. */
export function text(html: string): string {
  return String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slova(html: string): number {
  return text(html).split(' ').filter(Boolean).length;
}

/** Bez diakritiky, malými písmeny — na porovnávání a na `id`. */
export function holy(value: string): string {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function slug(value: string): string {
  return holy(value).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
}

function atribut(value: string): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** Jazyk pro `inLanguage` — e-shop uvnitř používá `cz`, svět `cs-CZ`. */
export function jazykZnacky(lang: string): string {
  const mapa: Record<string, string> = {
    cz: 'cs-CZ', cs: 'cs-CZ', sk: 'sk-SK', en: 'en', de: 'de-DE', pl: 'pl-PL', hu: 'hu-HU',
    at: 'de-AT', ro: 'ro-RO', fr: 'fr-FR', it: 'it-IT', es: 'es-ES'
  };
  return mapa[lang] ?? lang;
}

/**
 * Datum s časovou zónou.
 *
 * Upgates píše `CREATION_TIME` bez zóny (`2024-05-10T10:00:00`) a Google
 * u data bez zóny hlásí varování. Čas je místní — aplikace běží tam, kde
 * e-shop, takže zónu dá systém.
 */
export function isoSeZonou(value?: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return '';
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(raw)) return raw;
  const d = new Date(raw.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(Math.abs(n)).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const zona = `${off >= 0 ? '+' : '-'}${pad(Math.trunc(off / 60))}:${pad(off % 60)}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T`
    + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${zona}`;
}

/* ---------- JSON-LD od modelu ---------- */

const JSONLD = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

/**
 * Odstraní JSON-LD z textu a vrátí otázky z FAQ, které v něm byly.
 *
 * Otázky se nezahazují — když se z HTML nepodaří FAQ vyčíst, poslouží
 * jako záloha (ale jen ty, které v textu opravdu jsou).
 */
export function bezJsonLd(html: string): { html: string; faq: FaqPolozka[] } {
  const faq: FaqPolozka[] = [];
  const out = String(html ?? '').replace(JSONLD, (_m, body) => {
    try {
      const data = JSON.parse(String(body).trim());
      const projdi = (node: any) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) { node.forEach(projdi); return; }
        const typ = ([] as string[]).concat(node['@type'] ?? []);
        if (typ.includes('Question') && node.name) {
          const a = node.acceptedAnswer?.text ?? '';
          faq.push({ otazka: text(String(node.name)), odpoved: text(String(a)) });
          return;
        }
        for (const value of Object.values(node)) projdi(value);
      };
      projdi(data);
    } catch { /* rozbitý JSON — stejně pryč */ }
    return '';
  });
  return { html: out.replace(/\n{3,}/g, '\n\n').trim(), faq };
}

/* ---------- FAQ z textu ---------- */

const FAQ_NADPIS = new RegExp([
  '\\bFAQ\\b', 'čast[éa] otázk', 'často kladen', 'otázky a odpověd', 'na co se (nás )?ptáte',
  'najčastejšie', 'často klad', 'frequently asked', 'common questions', 'questions (and|&) answers',
  'häufig gestellte', 'häufige fragen', 'często zadawane', 'gyakori kérdés'
].join('|'), 'i');

/**
 * Otázky a odpovědi z viditelného textu článku.
 *
 * Najde nadpis sekce s FAQ a za ním prvky, jejichž text končí otazníkem —
 * `<h3>`, `<strong>`, `<summary>`, samostatný odstavec. Odpověď je text až
 * po další otázku. Google chce, aby FAQ ve strukturovaných datech bylo
 * na stránce vidět, a tohle je jediný způsob, jak to zaručit.
 */
export function faqZTextu(html: string): FaqPolozka[] {
  const zdroj = String(html ?? '').replace(JSONLD, '');
  const nadpis = /<(h2|h3|h4|div|p|strong|b)\b[^>]*>((?:(?!<\/?\1\b)[\s\S]){0,400}?)<\/\1>/gi;
  let start = -1;
  let m: RegExpExecArray | null;
  while ((m = nadpis.exec(zdroj))) {
    const t = text(m[2]);
    if (t.length <= 80 && FAQ_NADPIS.test(t)) { start = m.index + m[0].length; break; }
    if (t.length > 80) nadpis.lastIndex = m.index + 1;
  }
  if (start < 0) return [];
  // Nad nadpisem bývá popisek („FAQ") a pod ním teprve H2 „Časté otázky" —
  // ten k nadpisu patří, sekci neukončuje
  const hned = /^\s*<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/i.exec(zdroj.slice(start));
  if (hned && !/\?\s*$/.test(text(hned[1]))) start += hned[0].length;

  // Konec sekce: další H2, který není otázkou, tmavé CTA nebo konec textu
  let konec = zdroj.length;
  const dalsi = /<h2\b[^>]*>([\s\S]*?)<\/h2>/gi;
  dalsi.lastIndex = start;
  while ((m = dalsi.exec(zdroj))) {
    if (!/\?\s*$/.test(text(m[1]))) { konec = m.index; break; }
  }
  const cta = zdroj.slice(start).search(/linear-gradient\(135deg,\s*#111/i);
  if (cta >= 0) {
    // CTA je obalené v divu — konec až na začátku toho divu
    const div = zdroj.lastIndexOf('<div', start + cta);
    konec = Math.min(konec, div > start ? div : start + cta);
  }
  const usek = zdroj.slice(start, konec);

  const otazka = /<(h3|h4|h5|strong|b|summary|dt|p|div|span)\b[^>]*>((?:(?!<\/?\1\b)[\s\S])*?)<\/\1>/gi;
  const nalezene: { t: string; od: number; do: number }[] = [];
  while ((m = otazka.exec(usek))) {
    const t = text(m[2]);
    // Odstavec s otazníkem na konci může být i odpověď („…Chcete vědět víc?");
    // za otázku se bere jen tehdy, když je to jediná věta
    const blok = /^(p|div|span)$/i.test(m[1]);
    const jednaVeta = !/[.!?]\s+\S/.test(t.replace(/\?\s*$/, ''));
    if (t.length >= 8 && t.length <= 220 && /\?\s*$/.test(t) && (!blok || (jednaVeta && t.length <= 160))) {
      nalezene.push({ t, od: m.index, do: m.index + m[0].length });
    } else {
      otazka.lastIndex = m.index + 1;
    }
  }

  const out: FaqPolozka[] = [];
  nalezene.forEach((q, i) => {
    const dalsiOd = i + 1 < nalezene.length ? nalezene[i + 1].od : usek.length;
    let a = text(usek.slice(q.do, dalsiOd));
    if (a.length > 1200) {
      const tecka = a.lastIndexOf('. ', 1200);
      a = a.slice(0, tecka > 200 ? tecka + 1 : 1200).trim();
    }
    if (a.length >= 10 && !out.some(o => o.otazka === q.t)) out.push({ otazka: q.t, odpoved: a });
  });
  return out;
}

/** FAQ článku — z textu, a když tam není poznat, ze schématu od modelu. */
export function faqClanku(html: string): FaqPolozka[] {
  const zTextu = faqZTextu(html);
  if (zTextu.length >= 2) return zTextu;
  const { faq } = bezJsonLd(html);
  const viditelne = holy(text(html));
  const overene = faq.filter(f => f.otazka && f.odpoved
    && viditelne.includes(holy(f.otazka).replace(/\s+/g, ' ').slice(0, 60)));
  return overene.length >= 2 ? overene : zTextu;
}

/* ---------- úpravy HTML ---------- */

/** `id` u nadpisů H2 a H3, které ho nemají — kotvy pro odkazy na kapitoly. */
export function idNadpisu(html: string): string {
  const pouzite = new Set<string>();
  for (const m of String(html ?? '').matchAll(/\bid\s*=\s*["']([^"']+)["']/gi)) pouzite.add(m[1]);
  return String(html ?? '').replace(/<(h2|h3)\b([^>]*)>([\s\S]*?)<\/\1>/gi, (cely, tagName, attrs, inner) => {
    if (/\bid\s*=/.test(attrs)) return cely;
    let id = slug(text(inner)) || 'kapitola';
    let n = 2;
    while (pouzite.has(id)) id = `${slug(text(inner))}-${n++}`;
    pouzite.add(id);
    return `<${tagName} id="${id}"${attrs}>${inner}</${tagName}>`;
  });
}

/**
 * Obrázky: chybějící `alt`, líné načítání a asynchronní dekódování.
 *
 * První obrázek se nenačítá líně — bývá vidět hned po otevření a líné
 * načtení by ho zpozdilo (Core Web Vitals, LCP).
 */
export function upravObrazky(html: string, nahradniAlt: string): string {
  let poradi = 0;
  return String(html ?? '').replace(/<img\b([^>]*?)(\s*\/?)>/gi, (_m, attrs: string, konec: string) => {
    poradi++;
    let a = attrs;
    const alt = /\balt\s*=\s*(["'])(.*?)\1/i.exec(a);
    if (!alt) a += ` alt="${atribut(nahradniAlt)}"`;
    else if (!alt[2].trim()) a = a.replace(alt[0], `alt="${atribut(nahradniAlt)}"`);
    if (poradi > 1 && !/\bloading\s*=/i.test(a)) a += ' loading="lazy"';
    if (!/\bdecoding\s*=/i.test(a)) a += ' decoding="async"';
    return `<img${a}${konec}>`;
  });
}

/** Odkazy do nového okna bez `rel` — bezpečnost a čistota pro roboty. */
export function relOdkazu(html: string): string {
  return String(html ?? '').replace(/<a\b([^>]*\btarget\s*=\s*["']_blank["'][^>]*)>/gi, (cely, attrs) =>
    /\brel\s*=/.test(attrs) ? cely : `<a${attrs} rel="noopener">`);
}

const OBSAH_NAZEV: Record<string, string> = {
  cz: 'Obsah článku', cs: 'Obsah článku', sk: 'Obsah článku', en: 'In this article',
  de: 'Inhalt', pl: 'Spis treści', hu: 'Tartalom'
};

/**
 * Obsah s odkazy na kapitoly — u článků se čtyřmi a více H2.
 *
 * Odkazy jsou celou adresou s kotvou, ne jen `#kotva`: kdyby šablona
 * e-shopu měla `<base href>`, holá kotva by vedla na úvodní stránku.
 */
export function vlozObsah(html: string, url: string, lang: string): string {
  if (/data-obsah\b/.test(html)) return html;
  const kapitoly = [...String(html).matchAll(/<h2\b[^>]*\bid\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/h2>/gi)]
    .map(m => ({ id: m[1], t: text(m[2]) }))
    .filter(k => k.t);
  if (kapitoly.length < 4) return html;
  const polozky = kapitoly.map(k =>
    `<li style="margin:0 0 4px"><a href="${atribut(url)}#${k.id}" style="color:inherit;text-decoration:none">${k.t}</a></li>`
  ).join('');
  const box = `<nav data-obsah aria-label="${atribut(OBSAH_NAZEV[lang] ?? OBSAH_NAZEV.cz)}"`
    + ` style="padding:14px 18px;border-radius:14px;border:1px solid rgba(0,0,0,0.08);margin:1.2rem 0 1.6rem;background:#fafafa">`
    + `<div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:rgba(0,0,0,0.55);margin-bottom:8px">${OBSAH_NAZEV[lang] ?? OBSAH_NAZEV.cz}</div>`
    + `<ol style="margin:0;padding-left:1.2rem;font-size:0.95rem;line-height:1.6">${polozky}</ol></nav>`;
  // Za první odstavec — úvod má zůstat nahoře, obsah hned pod ním
  const prvni = /<\/p>/i.exec(html);
  if (!prvni) return box + html;
  const kde = prvni.index + prvni[0].length;
  return html.slice(0, kde) + box + html.slice(kde);
}

/* ---------- strukturovaná data ---------- */

function bezPrazdnych<T extends Record<string, any>>(o: T): T {
  const out: any = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    out[k] = v;
  }
  return out;
}

export function obrazkyZTextu(html: string): string[] {
  const out: string[] = [];
  for (const m of String(html ?? '').matchAll(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) {
    const src = m[1].replace(/&amp;/g, '&');
    if (/^https?:\/\//i.test(src) && !out.includes(src)) out.push(src);
  }
  return out;
}

/** Strukturovaná data článku jako jeden `<script type="application/ld+json">`. */
export function jsonLd(html: string, k: SeoKontext, faq = faqClanku(html)): string {
  const vydavatel = k.vydavatel ?? { nazev: 'Quentino' };
  const org = bezPrazdnych({
    '@type': 'Organization',
    '@id': `${k.domena}/#organizace`,
    name: vydavatel.nazev,
    url: k.domena || undefined,
    logo: vydavatel.logo ? { '@type': 'ImageObject', url: vydavatel.logo } : undefined
  });
  const obrazky = [k.obalka, ...obrazkyZTextu(html)].filter((u, i, all): u is string =>
    !!u && /^https?:\/\//i.test(u) && all.indexOf(u) === i).slice(0, 6);
  const zminky = (k.produkty ?? []).filter(p => p.nazev && p.url).slice(0, 12).map(p => bezPrazdnych({
    '@type': 'Thing', name: p.nazev, url: p.url, image: p.obrazek
  }));

  const clanek = bezPrazdnych({
    '@type': 'BlogPosting',
    '@id': `${k.url}#clanek`,
    mainEntityOfPage: { '@type': 'WebPage', '@id': k.url },
    url: k.url,
    headline: k.nazev.length > 110 ? `${k.nazev.slice(0, 107).trim()}…` : k.nazev,
    name: k.nazev,
    description: k.popis,
    image: obrazky,
    datePublished: isoSeZonou(k.vytvoreno),
    dateModified: isoSeZonou(k.zmeneno || k.vytvoreno),
    inLanguage: jazykZnacky(k.lang),
    wordCount: slova(html),
    keywords: (k.klicovaSlova ?? []).filter(Boolean).join(', '),
    author: k.autor?.jmeno
      ? bezPrazdnych({
        '@type': 'Person', name: k.autor.jmeno, jobTitle: k.autor.role || undefined,
        url: k.autor.url || undefined, worksFor: { '@id': org['@id'] }
      })
      : { '@id': org['@id'] },
    publisher: { '@id': org['@id'] },
    isAccessibleForFree: true,
    mentions: zminky
  });

  const graf: any[] = [clanek, org];
  if (faq.length >= 2) {
    graf.push({
      '@type': 'FAQPage',
      '@id': `${k.url}#faq`,
      inLanguage: jazykZnacky(k.lang),
      mainEntity: faq.map(f => ({
        '@type': 'Question', name: f.otazka,
        acceptedAnswer: { '@type': 'Answer', text: f.odpoved }
      }))
    });
  }
  if (k.domena) {
    graf.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: vydavatel.nazev, item: `${k.domena}/` },
        { '@type': 'ListItem', position: 2, name: k.nazev, item: k.url }
      ]
    });
  }
  // `</` uvnitř skriptu by ho ukončilo — v JSONu se zapíše jako `<\/`
  const json = JSON.stringify({ '@context': 'https://schema.org', '@graph': graf }).replace(/<\//g, '<\\/');
  return `<script type="application/ld+json">${json}</script>`;
}

/**
 * Článek připravený pro e-shop.
 *
 * Starý JSON-LD pryč, nadpisy s kotvami, obrázky s `alt` a líným načítáním,
 * případně obsah, a na konec čerstvá strukturovaná data.
 */
export function obohat(html: string, k: SeoKontext, data = true): { html: string; faq: FaqPolozka[] } {
  const faq = faqClanku(html);
  // Vypnutá data = text zůstane, jak je, i s tím, co do něj kdo napsal
  let out = data ? bezJsonLd(html).html : String(html ?? '');
  out = idNadpisu(out);
  out = upravObrazky(out, k.nazev);
  out = relOdkazu(out);
  if (k.obsah) out = vlozObsah(out, k.url, k.lang);
  if (data) out = `${out}\n${jsonLd(out, k, faq)}`;
  return { html: out, faq };
}

/* ---------- výrazy z rozboru ---------- */

/**
 * Hlavní a vedlejší výrazy z rozboru vyhledávání (`HLAVNÍ: …`, `VEDLEJŠÍ: …`).
 * Rozbor je v odrážkách a model ho občas tuční — na tom nesmí záležet.
 */
export function vyrazy(terms: string): { hlavni: string; vedlejsi: string[] } {
  const cisty = String(terms ?? '').replace(/[*_#>`]/g, '');
  const radek = (jmeno: RegExp) => {
    const m = new RegExp(`(?:^|\\n)\\s*[-•]?\\s*(?:${jmeno.source})\\s*[:：]\\s*(.*)`, 'i').exec(cisty);
    return (m?.[1] ?? '').trim();
  };
  const hlavni = radek(/HLAVN[ÍI]|MAIN|HLAVNÝ/).replace(/^["„“']|["“”']$/g, '').trim();
  const vedlejsi = radek(/VEDLEJŠ[ÍI]|VEDLEJSI|SECONDARY|VEDĽAJŠIE/)
    .split(/[,;]/).map(s => s.trim().replace(/^["„“']|["“”']$/g, '')).filter(Boolean);
  return { hlavni, vedlejsi };
}

/**
 * Obsahuje text výraz? Česky se skloňuje, takže se nehledá doslova:
 * stačí, když každé delší slovo výrazu má v textu slovo se stejným začátkem.
 */
export function obsahujeVyraz(textu: string, vyraz: string): boolean {
  const t = holy(textu);
  const slovaVyrazu = holy(vyraz).split(/[^a-z0-9]+/).filter(w => w.length >= 3);
  if (slovaVyrazu.length === 0) return false;
  const slovaTextu = t.split(/[^a-z0-9]+/).filter(Boolean);
  return slovaVyrazu.every(w => {
    const koren = w.length > 5 ? w.slice(0, Math.max(4, w.length - 2)) : w.slice(0, Math.max(3, w.length - 1));
    return slovaTextu.some(s => s.startsWith(koren));
  });
}

/* ---------- kontrola ---------- */

/** 1 odkaz, 2 odkazy, 5 odkazů */
function pocet(n: number, jeden: string, dva: string, pet: string): string {
  return `${n} ${n === 1 ? jeden : n >= 2 && n <= 4 ? dva : pet}`;
}

export interface SeoBod {
  uroven: 'ok' | 'tip' | 'pozor' | 'chyba';
  text: string;
}

export interface SeoVerze {
  lang: string;
  title: string;
  short: string;
  long: string;
  seo_title: string;
  seo_desc: string;
  seo_url: string;
}

/**
 * Kontrola článku před vydáním — co by vadilo vyhledávači nebo AI.
 *
 * Vrací body s úrovní a skóre 0–100. Nic se tu neopravuje: co jde opravit
 * samo (kotvy, `alt`, strukturovaná data), opraví export; tady se ukáže to,
 * co musí rozhodnout člověk.
 */
/**
 * Fráze, podle kterých se pozná text z AI „na jedno brdo".
 *
 * Patrik (23. 12.): aby Google i AI článek hodnotily kladně, ne jako slop.
 * Tyhle obraty nic neříkají a v článcích z modelů se opakují pořád dokola;
 * čtenář i hodnotitel kvality je pozná na první pohled.
 */
export const VATA: Record<string, string[]> = {
  cz: ['v dnešní době', 'v dnešní uspěchané době', 'v tomto článku se', 'v tomto článku vám', 'není žádným tajemstvím',
    'hraje klíčovou roli', 'klíčovou roli', 'pojďme se podívat', 'ponořme se', 'závěrem lze říci', 'na závěr lze',
    'v neposlední řadě', 'bezesporu', 'nezapomenutelný zážitek', 'dokonalý doplněk', 'ať už jde o', 'ať už se jedná o',
    'je třeba zmínit', 'stojí za zmínku', 'nelze opomenout', 'svět módy', 'zkrátka a dobře'],
  sk: ['v dnešnej dobe', 'v tomto článku sa', 'nie je žiadnym tajomstvom', 'zohráva kľúčovú úlohu', 'kľúčovú úlohu',
    'poďme sa pozrieť', 'na záver možno povedať', 'v neposlednom rade', 'bezpochyby', 'dokonalý doplnok',
    'či už ide o', 'stojí za zmienku'],
  en: ["in today's world", 'in this article', "it's no secret", 'plays a crucial role', 'plays a key role',
    "let's dive", 'delve into', 'in conclusion', 'last but not least', 'whether you', 'the perfect accessory',
    'elevate your', 'game-changer', 'unforgettable experience', 'it is worth noting']
};

/** Které fráze z `VATA` v textu jsou (bez ohledu na velikost písmen). */
export function vataVTextu(html: string, lang: string): string[] {
  const t = text(html).toLowerCase().replace(/\s+/g, ' ');
  const list = VATA[lang === 'cs' ? 'cz' : lang] ?? [];
  // Delší fráze vyhrává — „v dnešní uspěchané době" nehlásit ještě jednou jako „v dnešní době"
  const found = list.filter(f => t.includes(f));
  return found.filter(f => !found.some(g => g !== f && g.includes(f)));
}

export function kontrola(v: SeoVerze, o: {
  cilSlov?: number; hlavni?: string; domeny?: string[]; data?: boolean; lang?: string;
} = {}): { skore: number; body: SeoBod[]; faq: FaqPolozka[] } {
  const body: SeoBod[] = [];
  const html = v.long ?? '';
  const seoTitle = (v.seo_title || v.title || '').trim();
  const seoDesc = (v.seo_desc || '').trim();

  // Titulek do výsledků vyhledávání
  if (!seoTitle) body.push({ uroven: 'chyba', text: 'Chybí SEO titulek.' });
  else if (seoTitle.length > 60) body.push({ uroven: 'pozor', text: `SEO titulek má ${seoTitle.length} znaků — Google ukáže zhruba 60, zbytek usekne.` });
  else if (seoTitle.length < 30) body.push({ uroven: 'tip', text: `SEO titulek má jen ${seoTitle.length} znaků — je místo na výstižnější (30–60).` });
  else body.push({ uroven: 'ok', text: `SEO titulek ${seoTitle.length} znaků.` });

  if (!seoDesc) body.push({ uroven: 'chyba', text: 'Chybí SEO popis — Google si pak vybere kus textu sám.' });
  else if (seoDesc.length > 160) body.push({ uroven: 'pozor', text: `SEO popis má ${seoDesc.length} znaků — ve výsledcích se usekne (doporučeno 120–155).` });
  else if (seoDesc.length < 70) body.push({ uroven: 'tip', text: `SEO popis má jen ${seoDesc.length} znaků — dá se využít víc (120–155).` });
  else body.push({ uroven: 'ok', text: `SEO popis ${seoDesc.length} znaků.` });

  const adresa = (v.seo_url || '').trim();
  if (!adresa) body.push({ uroven: 'chyba', text: 'Chybí SEO adresa.' });
  else if (/[^a-z0-9-]/.test(adresa)) body.push({ uroven: 'chyba', text: 'SEO adresa má velká písmena, diakritiku nebo mezery — povolená jsou malá písmena, číslice a pomlčky.' });
  else if (adresa.length > 75) body.push({ uroven: 'tip', text: `SEO adresa je dlouhá (${adresa.length} znaků) — kratší se lépe sdílí.` });

  if (!(v.short || '').trim()) body.push({ uroven: 'pozor', text: 'Chybí krátký popis do výpisu článků.' });

  // Hlavní výraz
  const hlavni = (o.hlavni || '').trim();
  if (hlavni) {
    const prvniOdstavec = text(/<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(html)?.[1] ?? '');
    const h2 = [...html.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/gi)].map(m => text(m[1])).join(' · ');
    const kde: string[] = [];
    if (!obsahujeVyraz(seoTitle, hlavni)) kde.push('SEO titulku');
    if (!obsahujeVyraz(v.title, hlavni)) kde.push('názvu');
    if (!obsahujeVyraz(prvniOdstavec, hlavni)) kde.push('prvním odstavci');
    if (!obsahujeVyraz(h2, hlavni)) kde.push('žádném H2');
    if (seoDesc && !obsahujeVyraz(seoDesc, hlavni)) kde.push('SEO popisu');
    body.push(kde.length
      ? { uroven: kde.length > 2 ? 'pozor' : 'tip', text: `Hlavní výraz „${hlavni}" chybí v ${kde.join(', ')}.` }
      : { uroven: 'ok', text: `Hlavní výraz „${hlavni}" je v titulku, názvu, úvodu i nadpisu.` });
  }

  // Stavba
  if (/<h1\b/i.test(html)) body.push({ uroven: 'pozor', text: 'V textu je H1 — název článku už jako H1 vypisuje e-shop, dva H1 matou vyhledávač.' });
  const h2 = (html.match(/<h2\b/gi) ?? []).length;
  if (h2 === 0) body.push({ uroven: 'pozor', text: 'Článek nemá žádný H2 — bez nadpisů ho vyhledávač ani AI nerozdělí na části.' });
  const prvniH2 = html.search(/<h2\b/i);
  const prvniH3 = html.search(/<h3\b/i);
  if (prvniH3 >= 0 && (prvniH2 < 0 || prvniH3 < prvniH2)) body.push({ uroven: 'tip', text: 'H3 je dřív než první H2 — nadpisy mají jít po řadě.' });

  const dlouhe = [...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].filter(m => slova(m[1]) > 120).length;
  if (dlouhe) body.push({ uroven: 'tip', text: `${dlouhe}× odstavec delší než 120 slov — na telefonu se čte špatně.` });

  // FAQ
  const faq = faqClanku(html);
  if (faq.length >= 2) body.push({ uroven: 'ok', text: `FAQ: ${pocet(faq.length, 'otázka', 'otázky', 'otázek')} — půjdou do strukturovaných dat.` });
  else body.push({ uroven: 'tip', text: 'Bez čitelného FAQ — otázky a odpovědi rády citují AI vyhledávače. Otázka jako H3 s otazníkem, odpověď pod ní.' });

  // Obrázky
  const img = [...html.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  const bezAlt = img.filter(t => !/\balt\s*=\s*["'][^"']+["']/i.test(t)).length;
  if (img.length === 0) body.push({ uroven: 'tip', text: 'Článek nemá žádný obrázek — s obrázkem se lépe sdílí a ukazuje ve výsledcích.' });
  else if (bezAlt) body.push({ uroven: 'pozor', text: `${bezAlt}× obrázek bez popisu (alt) — export doplní název článku, lepší je popsat, co je na fotce.` });
  else body.push({ uroven: 'ok', text: `Obrázky (${img.length}) mají popis.` });

  // Odkazy
  const odkazy = [...html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)].map(m => m[1]);
  const domeny = (o.domeny ?? []).map(d => holy(d).replace(/^https?:\/\/(www\.)?/, '').replace(/\/+$/, '')).filter(Boolean);
  const vnitrni = odkazy.filter(u => u.startsWith('/') || domeny.some(d => holy(u).includes(d))).length;
  if (vnitrni === 0) body.push({ uroven: 'pozor', text: 'Žádný odkaz na e-shop — článek má vést na produkty nebo kategorie.' });
  else body.push({ uroven: 'ok', text: `${pocet(vnitrni, 'odkaz', 'odkazy', 'odkazů')} na e-shop.` });

  // Délka
  const n = slova(html);
  if (o.cilSlov && (n < o.cilSlov * 0.75 || n > o.cilSlov * 1.35)) {
    body.push({ uroven: 'tip', text: `Má ${n} slov, zadání bylo ${o.cilSlov}.` });
  }
  if (n < 300) body.push({ uroven: 'pozor', text: `Jen ${n} slov — na téma, které má vyhledávač ukázat, je to málo.` });

  // Výplňové fráze typické pro texty z AI
  const vata = vataVTextu(html, o.lang ?? 'cz');
  if (vata.length) {
    body.push({
      uroven: vata.length > 2 ? 'pozor' : 'tip',
      text: `Výplňové fráze, podle kterých se pozná text z AI: ${vata.map(f => `„${f}"`).join(', ')}. Přepiš je konkrétně, nebo je škrtni.`
    });
  } else if (n >= 300) {
    body.push({ uroven: 'ok', text: 'Bez typických výplňových frází z AI.' });
  }

  // Strukturovaná data
  if (o.data !== false) body.push({ uroven: 'ok', text: 'Strukturovaná data (článek, FAQ, drobečková navigace) doplní export.' });
  else if (!/application\/ld\+json/i.test(html)) body.push({ uroven: 'tip', text: 'Strukturovaná data jsou v nastavení vypnutá a text žádná nemá.' });

  const vaha = { ok: 0, tip: 3, pozor: 9, chyba: 18 } as const;
  const skore = Math.max(0, 100 - body.reduce((s, b) => s + vaha[b.uroven], 0));
  return { skore, body, faq };
}
