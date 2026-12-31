/** Databáze, šifrování a odesílání na telefon. */
const env = (k: string) => Deno.env.get(k) ?? '';
export const KLIC = () => env('HLIDAC_KLIC').trim();

/* ---------- databáze (PostgREST) ---------- */

function servisniKlic(): string {
  try {
    const nove = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}');
    const k = nove.default ?? Object.values(nove)[0];
    if (typeof k === 'string' && k) return k;
  } catch { /* projekt má jen starší klíče */ }
  return env('SUPABASE_SERVICE_ROLE_KEY');
}

// deno-lint-ignore no-explicit-any
export async function db(metoda: string, cesta: string, data?: unknown, prefer = ''): Promise<any[]> {
  const k = servisniKlic();
  const h: Record<string, string> = { apikey: k, 'Content-Type': 'application/json' };
  if (k.startsWith('eyJ')) h.Authorization = `Bearer ${k}`;
  if (prefer) h.Prefer = prefer;
  const r = await fetch(`${env('SUPABASE_URL')}/rest/v1/${cesta}`, {
    method: metoda, headers: h, body: data === undefined ? undefined : JSON.stringify(data), signal: AbortSignal.timeout(15_000)
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`Databáze ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : [];
}

export async function cti<T>(id: string, vychozi: T): Promise<T> {
  return (await db('GET', `hlidac_nastaveni?id=eq.${id}&select=hodnota`))[0]?.hodnota ?? vychozi;
}
export async function uloz(id: string, hodnota: unknown): Promise<void> {
  await db('POST', 'hlidac_nastaveni', { id, hodnota }, 'resolution=merge-duplicates,return=minimal');
}

/* ---------- klíče a šifrování ---------- */

const te = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

/** Z hlavního klíče se odvodí slabší: telefon a plánovač nesmí měnit schránky. */
export async function odvozeny(ucel: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', te.encode(KLIC()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, te.encode(ucel)));
}
export function stejne(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function sifra(): Promise<CryptoKey> {
  return await crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', te.encode(`sifra:${KLIC()}`)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const zB64 = (s: string) => Uint8Array.from(atob(s), z => z.charCodeAt(0));

export async function zamkni(data: unknown): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await sifra(), te.encode(JSON.stringify(data)));
  return `${b64(iv)}.${b64(new Uint8Array(c))}`;
}
// deno-lint-ignore no-explicit-any
export async function odemkni(s: string): Promise<any> {
  const [iv, c] = s.split('.');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: zB64(iv) }, await sifra(), zB64(c))));
}

/* ---------- push od Applu ---------- */

export interface Zprava { druh: string; titulek: string; text: string; odkaz?: string; klic?: string; cislo?: string }
interface Apns { p8: string; keyId: string; teamId: string; bundleId: string }

const b64url = (b: Uint8Array) => b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export async function podepis(a: Apns, iat: number): Promise<string> {
  const der = zB64(a.p8.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
  const k = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const telo = `${b64url(te.encode(JSON.stringify({ alg: 'ES256', kid: a.keyId })))}.${b64url(te.encode(JSON.stringify({ iss: a.teamId, iat })))}`;
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, te.encode(telo));
  return `${telo}.${b64url(new Uint8Array(sig))}`;
}

/**
 * Průkaz pro Apple se musí používat opakovaně: kdo si vyrobí nový častěji než
 * po dvaceti minutách, dostane TooManyProviderTokenUpdates. Funkce si mezi
 * spuštěními nic nepamatuje, proto leží (zašifrovaný) v databázi.
 */
async function prukaz(a: Apns, novy = false): Promise<string> {
  const ted = Math.floor(Date.now() / 1000);
  if (!novy) {
    try {
      const u = await odemkni((await cti('apns_prukaz', { sifra: '' })).sifra);
      if (u.keyId === a.keyId && ted - u.iat < 45 * 60) return u.jwt;
    } catch { /* ještě není */ }
  }
  const jwt = await podepis(a, ted);
  await uloz('apns_prukaz', { sifra: await zamkni({ jwt, iat: ted, keyId: a.keyId }) });
  return jwt;
}

export async function apnsNastaveni(): Promise<Apns | null> {
  const s = (await cti('apns', { sifra: '' })).sifra;
  return s ? await odemkni(s) : null;
}

const SERVERY: Record<string, string> = { ostre: 'https://api.push.apple.com', zkusebni: 'https://api.sandbox.push.apple.com' };

async function naTelefon(a: Apns, jwt: string, z: Zprava, token: string, prostredi: string): Promise<{ ok: boolean; duvod: string }> {
  const h: Record<string, string> = {
    authorization: `bearer ${jwt}`, 'apns-topic': a.bundleId, 'apns-push-type': 'alert', 'apns-priority': '10',
    // Telefon bez signálu ji dostane, až se připojí — nejdéle do dne
    'apns-expiration': String(Math.floor(Date.now() / 1000) + 86_400)
  };
  if (z.klic) h['apns-collapse-id'] = hex(await crypto.subtle.digest('SHA-256', te.encode(z.klic))).slice(0, 40);
  const r = await fetch(`${env('HLIDAC_APNS') || SERVERY[prostredi]}/3/device/${token}`, {
    method: 'POST', headers: h, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      aps: {
        alert: { title: z.titulek, body: z.text }, sound: 'default', 'thread-id': z.druh, 'interruption-level': 'active',
        // Probudí aplikaci: stáhne objednávku a přepíše čísla na widgetu
        'content-available': 1,
        // Tlačítka v upozornění — jen když je jasné, koho se týkají (Akce.swift)
        ...(z.druh === 'chat' && /[?&]id=/.test(z.odkaz ?? '') ? { category: 'CHAT' } : z.cislo ? { category: 'OBJEDNAVKA' } : {})
      },
      link: z.odkaz ?? '', cislo: z.cislo ?? ''
    })
  });
  const t = await r.text();
  if (r.ok) return { ok: true, duvod: '' };
  let duvod = String(r.status);
  try { duvod = JSON.parse(t).reason ?? duvod; } catch { /* bez vysvětlení */ }
  return { ok: false, duvod };
}

/** Pošle na všechny telefony. Vrací, kolika to došlo, a poslední důvod neúspěchu. */
async function pushem(z: Zprava): Promise<{ ok: number; telefonu: number; chyba: string }> {
  const a = await apnsNastaveni();
  if (!a) return { ok: 0, telefonu: 0, chyba: '' };
  const telefony = await db('GET', 'hlidac_zarizeni?select=token,prostredi');
  if (!telefony.length) return { ok: 0, telefonu: 0, chyba: '' };
  let jwt = await prukaz(a);
  let ok = 0; let chyba = '';
  let obnoveno = false;
  for (const t of telefony) {
    try {
      let r = await naTelefon(a, jwt, z, t.token, t.prostredi);
      if (r.duvod === 'ExpiredProviderToken' && !obnoveno) {
        obnoveno = true;
        jwt = await prukaz(a, true);
        r = await naTelefon(a, jwt, z, t.token, t.prostredi);
      }
      if (r.duvod === 'BadDeviceToken' || r.duvod === 'BadEnvironmentKeyInToken') {
        // Aplikace z TestFlightu a z Xcode mají každá svůj server — zkusí se druhý
        const jine = t.prostredi === 'ostre' ? 'zkusebni' : 'ostre';
        r = await naTelefon(a, jwt, z, t.token, jine);
        if (r.ok) await db('PATCH', `hlidac_zarizeni?token=eq.${t.token}`, { prostredi: jine }, 'return=minimal');
      }
      if (r.ok) ok++;
      else {
        chyba = r.duvod;
        // Aplikace byla odinstalovaná; nová instalace se přihlásí s novým číslem
        if (r.duvod === 'Unregistered' || r.duvod === 'ExpiredToken') await db('DELETE', `hlidac_zarizeni?token=eq.${t.token}`, undefined, 'return=minimal');
      }
    } catch (e) { chyba = (e as Error).message; }
  }
  return { ok, telefonu: telefony.length, chyba };
}

/* ---------- odeslání ---------- */

export interface Obecne {
  ntfyServer: string; ntfyTopic: string; ntfy: boolean;
  posta: boolean; objednavky: boolean; chat: boolean;
  /** Domény našeho e-shopu — jen od nich může přijít potvrzení objednávky */
  domeny: string[];
  chatOd: string;
}
export const VYCHOZI: Obecne = {
  ntfyServer: '', ntfyTopic: '', ntfy: true, posta: true, objednavky: true, chat: true, domeny: [], chatOd: ''
};
const ZNACKY: Record<string, string> = { mail: 'envelope', order: 'shopping_cart', chat: 'speech_balloon', system: 'warning' };

export async function odesli(z: Zprava, n: Obecne): Promise<{ ok: boolean; push: number; ntfy: boolean; chyba: string }> {
  const p = await pushem(z).catch(e => ({ ok: 0, telefonu: 1, chyba: (e as Error).message }));
  let ntfy = false; let chyba = p.chyba;
  const chceNtfy = !!n.ntfyTopic && (n.ntfy || p.ok === 0);
  if (chceNtfy) {
    try {
      const r = await fetch((n.ntfyServer || 'https://ntfy.sh').replace(/\/+$/, ''), {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(10_000),
        body: JSON.stringify({
          topic: n.ntfyTopic, title: z.titulek, message: z.text, tags: [ZNACKY[z.druh] ?? 'bell'],
          priority: z.druh === 'mail' ? 3 : 4, ...(z.odkaz ? { click: z.odkaz } : {})
        })
      });
      await r.body?.cancel();
      ntfy = r.ok;
      if (!r.ok) chyba = `ntfy ${r.status}`;
    } catch (e) { chyba = (e as Error).message; }
  }
  await uloz('push_stav', { kdy: new Date().toISOString(), push: p.ok, telefonu: p.telefonu, ntfy, chyba: p.chyba || (chceNtfy && !ntfy ? chyba : '') }).catch(() => {});
  // Když není nastavená žádná cesta, opakováním se nic nespraví
  return { ok: p.ok > 0 || ntfy || (!p.telefonu && !n.ntfyTopic), push: p.ok, ntfy, chyba };
}

/* ---------- každá věc jen jednou ---------- */

/**
 * Zabere si událost. Mac i hlídač se o téže zprávě dozvědí skoro naráz;
 * rozhoduje databáze, viz `hlidac_zaber` v src/main/hlidacSql.ts.
 */
const zaber = async (klic: string) => (await db('POST', 'rpc/hlidac_zaber', { ktery: klic })) as unknown as 'moje' | 'hotovo' | 'ceka';

const pocet = (n: number, par: string, moc: string) => `${n} ${n < 5 ? par : moc}`;

/** Ohlásí události; víc než tři stejného druhu naráz shrne. `vse` = nic nezbylo na příště. */
export async function oznam(udalosti: Zprava[], n: Obecne): Promise<{ vse: boolean; poslano: number; chyba: string }> {
  const moje: Zprava[] = [];
  let vse = true;
  for (const u of udalosti) {
    const s = u.klic ? await zaber(u.klic) : 'moje';
    if (s === 'moje') moje.push(u);
    if (s === 'ceka') vse = false;
  }
  const davky: { z: Zprava; klice: string[] }[] = [];
  for (const druh of new Set(moje.map(u => u.druh))) {
    const d = moje.filter(u => u.druh === druh);
    if (d.length <= 3) { for (const u of d) davky.push({ z: u, klice: u.klic ? [u.klic] : [] }); continue; }
    const titulek = druh === 'order' ? pocet(d.length, 'nové objednávky', 'nových objednávek')
      : druh === 'chat' ? pocet(d.length, 'nové zprávy v chatu', 'nových zpráv v chatu')
        : pocet(d.length, 'nové zprávy', 'nových zpráv');
    const radky = d.map(u => druh === 'order'
      ? `${u.text.split('\n').pop()}${u.titulek.includes('·') ? ` · ${u.titulek.split('· ').pop()}` : ''}`
      : `${u.titulek}: ${u.text}`);
    davky.push({
      z: { druh, titulek, text: radky.join('\n').slice(0, 400), odkaz: druh === 'chat' ? 'quentino-mail://chat' : 'quentino-mail://mail' },
      klice: d.map(u => u.klic ?? '').filter(Boolean)
    });
  }
  let poslano = 0; let chyba = '';
  for (const { z, klice } of davky) {
    const r = await odesli(z, n);
    for (const k of klice) {
      const q = `hlidac_odeslano?klic=eq.${encodeURIComponent(k)}`;
      if (r.ok) await db('PATCH', q, { hotovo: true }, 'return=minimal');
      else await db('DELETE', q, undefined, 'return=minimal');
    }
    if (r.ok) poslano++; else { vse = false; chyba = r.chyba; }
  }
  return { vse, poslano, chyba };
}
