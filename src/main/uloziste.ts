/**
 * Zápis do úložiště Supabase — s opakováním chvilkových chyb.
 *
 * Patrik (24. 12.): „Plán se nepodařilo vystavit: 544
 * {"statusCode":"544","error":"DatabaseTimeout"}" u textů na stránkách.
 *
 * 544 je odpověď úložiště Supabase, když jeho databáze nestihla odpovědět
 * — projekt je přetížený, nebo se teprve probouzí. Je to chvilková věc:
 * stejný požadavek o pár vteřin později projde. Totéž platí pro 502–504,
 * 429 (moc požadavků najednou) a výpadek sítě. Zápis se proto zkusí
 * několikrát s rostoucí pauzou (a s pauzou, o kterou si server řekne);
 * teprve pak se ukáže chyba — a lidsky, ne jako JSON.
 */

/**
 * Doplněk hlavičky `cache-control` pro veřejné soubory na webu (texty,
 * bannery, recenze, kabina): když úložiště leží, smí CDN i prohlížeč
 * podat poslední dobrou kopii (`stale-if-error` týden) a po vypršení se
 * kopie použije hned a čerstvá se stáhne na pozadí (`stale-while-revalidate`).
 */
export const STARE_PRI_VYPADKU = 'stale-while-revalidate=86400, stale-if-error=604800';

/** Stavy, které znamenají „zkus to za chvíli", ne „děláš to špatně" */
const PRECHODNE = new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 544, 546]);

export function jePrechodna(status: number, text = ''): boolean {
  return PRECHODNE.has(status) || /DatabaseTimeout|timed out|timeout|temporarily unavailable|ECONNRESET/i.test(text);
}

/** Pauzy mezi pokusy (ms) — celkem do čtvrt minuty. Zkoušky si je zkrátí. */
export const PAUZY = [1500, 4000, 9000];
export const volby = { pauzy: PAUZY };

/**
 * Pošle požadavek a chvilkové chyby zopakuje. `posli` musí pokaždé
 * vytvořit nový požadavek (tělo se nedá poslat dvakrát).
 *
 * Vrací poslední odpověď — i neúspěšnou; o tom, co s ní, rozhoduje volající.
 */
export async function sOpakovanim(posli: () => Promise<Response>, pauzy: number[] = volby.pauzy,
  spat: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms))): Promise<Response> {
  let posledniChyba: unknown = null;
  for (let pokus = 0; pokus <= pauzy.length; pokus++) {
    let res: Response | null = null;
    try {
      res = await posli();
    } catch (e) {
      /* Jistič: projekt leží — neopakovat, nebušit */
      if (e instanceof SupabaseNedostupne) throw e;
      /* Výpadek sítě, odmítnuté spojení — taky chvilkové */
      posledniChyba = e;
    }
    /* 400 s „DatabaseTimeout" v těle je taky chvilková (úložiště to tak občas posílá) */
    let prechodna = !!res && !res.ok && jePrechodna(res.status);
    if (res && !res.ok && !prechodna && res.status === 400) {
      try { prechodna = /DatabaseTimeout|timed out/i.test(await res.clone().text()); } catch { /* tělo nejde přečíst */ }
    }
    if (res && !prechodna) return res;
    if (pokus === pauzy.length) {
      if (res) return res;
      throw posledniChyba instanceof Error ? posledniChyba : new Error(String(posledniChyba));
    }
    /* Server si může říct, kdy to zkusit znovu (Retry-After v sekundách) */
    const zaS = Number(res?.headers.get('retry-after') ?? '');
    const cekej = Number.isFinite(zaS) && zaS > 0 ? Math.min(15_000, zaS * 1000) : pauzy[pokus];
    try { await res?.text(); } catch { /* tělo se zahodí */ }
    await spat(cekej);
  }
  throw new Error('nedosažitelné');
}

/**
 * Hláška pro člověka: chvilková chyba úložiště řekne, co se děje a že
 * to aplikace zkusí sama znovu; ostatní zůstanou, jak je server poslal.
 */
export function srozumitelne(co: string, status: number, text: string): string {
  if (status === 544 || /DatabaseTimeout/i.test(text)) {
    return `${co}: úložiště Supabase nestihlo odpovědět (databáze je přetížená nebo se probouzí). `
      + 'Zkusil jsem to několikrát — za chvíli to zkusím znovu sám.';
  }
  if (jePrechodna(status, text)) {
    return `${co}: úložiště Supabase teď neodpovídá (${status}). Za chvíli to zkusím znovu sám.`;
  }
  return `${co}: ${status} ${text.slice(0, 200)}`;
}

/** Chyba, u které má smysl to za chvíli zkusit znovu */
export class ChvilkovaChyba extends Error {
  constructor(message: string) { super(message); this.name = 'ChvilkovaChyba'; }
}

/* ---------- jistič: když projekt Supabase leží, nebušit do něj ---------- */

/**
 * Patrik (24. 12.): projekt Supabase hlásil „Database Unhealthy" a aplikace
 * do něj dál posílala desítky dotazů za minutu (chat, poukazy, kabina) —
 * v záznamech stovky 522 a 544 za čtyřicet minut. Ležící databázi to
 * nepomůže vstát.
 *
 * Jistič: po třech chvilkových chybách za sebou (522, 544, 503…, výpadek
 * spojení) se dotazy na ten projekt na chvíli nepouštějí — minuta, pak
 * dvě, čtyři… nejvýš deset. První úspěch jistič vrátí.
 */
export class SupabaseNedostupne extends ChvilkovaChyba {
  constructor(public zaSekund: number) {
    super(`Supabase teď neodpovídá (databáze projektu hlásí chybu) — aplikace ho na ${zaSekund >= 60 ? `${Math.round(zaSekund / 60)} min` : `${zaSekund} s`} nechá být a zkusí to znovu sama.`);
    this.name = 'SupabaseNedostupne';
  }
}

const VYPADKOVE = new Set([502, 503, 504, 520, 521, 522, 523, 524, 544, 546]);
const jistice = new Map<string, { chyb: number; pauzaDo: number; pauza: number }>();

/**
 * Od kdy projekt hlásí výpadek — jen podle odpovědí serveru (522, 544…),
 * ne podle chyb sítě: když vypadne internet u nás, Supabase za to nemůže
 * a upozornění „projekt leží" by bylo planý poplach.
 */
const vypadky = new Map<string, number>();

export function vypadkyHostu(): { host: string; od: number }[] {
  return [...vypadky.entries()].map(([host, od]) => ({ host, od }));
}

/** Zkoušky: jistič zpátky do klidu */
export function resetJistice(): void { jistice.clear(); vypadky.clear(); }

export function stavJistice(host: string) {
  return jistice.get(host) ?? { chyb: 0, pauzaDo: 0, pauza: 0 };
}

export function zaznamenej(host: string, status: number): void {
  const j = { ...stavJistice(host) };
  if (status && !VYPADKOVE.has(status)) { jistice.delete(host); vypadky.delete(host); return; }
  if (status && !vypadky.has(host)) vypadky.set(host, Date.now());
  j.chyb++;
  if (j.chyb >= 3) {
    j.pauza = Math.min(600_000, j.pauza ? j.pauza * 2 : 60_000);
    j.pauzaDo = Date.now() + j.pauza;
    j.chyb = 0;
  }
  jistice.set(host, j);
}

/**
 * `fetch` na projekt Supabase přes jistič: když projekt leží, vůbec se
 * nevolá (hned `SupabaseNedostupne`), jinak se výsledek započítá.
 */
export async function supabaseFetch(url: string, init?: RequestInit): Promise<Response> {
  let host = '';
  try { host = new URL(url).host; } catch { host = ''; }
  const j = stavJistice(host);
  if (host && j.pauzaDo > Date.now()) throw new SupabaseNedostupne(Math.ceil((j.pauzaDo - Date.now()) / 1000));
  try {
    const res = await fetch(url, init);
    if (host) zaznamenej(host, res.status);
    return res;
  } catch (e) {
    if (host) zaznamenej(host, 0);
    throw e;
  }
}
