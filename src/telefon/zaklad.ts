/**
 * To, co má JavaScript v prohlížeči nebo v Node samozřejmě a co holý
 * JavaScriptCore na iPhonu nemá: časovače, `fetch`, adresy, výpis.
 *
 * Importuje se jako první — moduly z Macu s tím počítají hned při načtení.
 */
import { Buffer } from 'buffer/';
import { h, cekej, hotovo, kousek } from './most';

const g = globalThis as any;
g.global = g;
g.Buffer = Buffer;
g.process = { platform: 'ios', env: {}, versions: {}, pid: 1, nextTick: (fn: any, ...a: any[]) => { void Promise.resolve().then(() => fn(...a)); } };

const vypis = (...a: any[]) => h.zapis(a.map(x => (x instanceof Error ? `${x.message}\n${x.stack ?? ''}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
g.console = { log: vypis, info: vypis, warn: vypis, error: vypis, debug: () => {} };

/* ---------- časovače ---------- */
let citac = 0;
const casovace = new Map<number, { fn: () => void; opakuj: number }>();
const spust = (fn: any, ms: number, args: any[], opakuj: boolean) => {
  const id = ++citac;
  const po = Math.max(0, Number(ms) || 0);
  casovace.set(id, { fn: () => fn(...args), opakuj: opakuj ? Math.max(50, po) : 0 });
  h.casovac(id, po);
  // Node vrací objekt s `unref`; některé moduly ho volají
  return { id, unref() { return this; }, ref() { return this; }, [Symbol.toPrimitive]: () => id };
};
const zrus = (t: any) => { if (t != null) casovace.delete(Number(typeof t === 'object' ? t.id : t)); };
g.setTimeout = (fn: any, ms = 0, ...a: any[]) => spust(fn, ms, a, false);
g.setInterval = (fn: any, ms = 0, ...a: any[]) => spust(fn, ms, a, true);
g.setImmediate = (fn: any, ...a: any[]) => spust(fn, 0, a, false);
g.clearTimeout = zrus; g.clearInterval = zrus; g.clearImmediate = zrus;
g.__casovac = (id: number) => {
  const one = casovace.get(id);
  if (!one) return;
  if (one.opakuj) h.casovac(id, one.opakuj); else casovace.delete(id);
  try { one.fn(); } catch (e) { vypis('časovač', e); }
};
g.__hotovo = hotovo;
g.__kousek = kousek;

/* ---------- texty ---------- */
g.TextEncoder ??= class { encode(s = '') { return new Uint8Array(Buffer.from(String(s), 'utf8')); } };
g.TextDecoder ??= class {
  constructor(private kod = 'utf-8') {}
  decode(b?: any) { return b ? Buffer.from(b.buffer ?? b, b.byteOffset ?? 0, b.byteLength).toString(/^(latin1|windows-125|iso-8859)/i.test(this.kod) ? 'latin1' : 'utf8') : ''; }
};
g.btoa ??= (s: string) => Buffer.from(s, 'latin1').toString('base64');
g.atob ??= (s: string) => Buffer.from(s, 'base64').toString('latin1');
g.structuredClone ??= (v: any) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));

/* ---------- adresy ---------- */
const kod = (s: string) => encodeURIComponent(s).replace(/%20/g, '+').replace(/[!'()~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const dekod = (s: string) => { try { return decodeURIComponent(s.replace(/\+/g, ' ')); } catch { return s; } };
class Parametry {
  private p: [string, string][] = [];
  zmena?: () => void;
  constructor(v?: any) {
    if (!v) return;
    if (typeof v === 'string') {
      for (const one of v.replace(/^\?/, '').split('&')) {
        if (!one) continue;
        const i = one.indexOf('=');
        this.p.push(i < 0 ? [dekod(one), ''] : [dekod(one.slice(0, i)), dekod(one.slice(i + 1))]);
      }
    } else if (typeof v[Symbol.iterator] === 'function') for (const [k, x] of v) this.p.push([String(k), String(x)]);
    else for (const [k, x] of Object.entries(v)) this.p.push([k, String(x)]);
  }
  get(k: string) { return this.p.find(x => x[0] === k)?.[1] ?? null; }
  getAll(k: string) { return this.p.filter(x => x[0] === k).map(x => x[1]); }
  has(k: string) { return this.p.some(x => x[0] === k); }
  set(k: string, v: any) {
    const i = this.p.findIndex(x => x[0] === k);
    if (i < 0) this.p.push([k, String(v)]);
    else { this.p[i] = [k, String(v)]; this.p = this.p.filter((x, j) => j <= i || x[0] !== k); }
    this.zmena?.();
  }
  append(k: string, v: any) { this.p.push([k, String(v)]); this.zmena?.(); }
  delete(k: string) { this.p = this.p.filter(x => x[0] !== k); this.zmena?.(); }
  forEach(fn: any) { this.p.forEach(([k, v]) => fn(v, k, this)); }
  keys() { return this.p.map(x => x[0])[Symbol.iterator](); }
  values() { return this.p.map(x => x[1])[Symbol.iterator](); }
  entries() { return this.p.slice()[Symbol.iterator](); }
  [Symbol.iterator]() { return this.entries(); }
  toString() { return this.p.map(([k, v]) => `${kod(k)}=${kod(v)}`).join('&'); }
}
class Adresa {
  protocol = ''; username = ''; password = ''; hostname = ''; port = ''; pathname = '/'; hash = ''; search = '';
  searchParams: Parametry;
  constructor(text: any, zaklad?: any) {
    let s = String(text).trim();
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
      if (!zaklad) throw new TypeError(`Neplatná adresa: ${s}`);
      const z = new Adresa(String(zaklad));
      if (s.startsWith('//')) s = z.protocol + s;
      else if (s.startsWith('/')) s = z.origin + s;
      else if (s.startsWith('?')) s = z.origin + z.pathname + s;
      else if (s.startsWith('#')) s = z.origin + z.pathname + z.search + s;
      else s = z.origin + z.pathname.replace(/[^/]*$/, '') + s;
    }
    const m = s.match(/^([a-z][a-z0-9+.-]*:)(?:\/\/(?:([^:@/?#]*)(?::([^@/?#]*))?@)?([^:/?#]*)(?::(\d+))?)?([^?#]*)(\?[^#]*)?(#.*)?$/i);
    if (!m || (/^https?:$/i.test(m[1]) && !m[4])) throw new TypeError(`Neplatná adresa: ${s}`);
    this.protocol = m[1].toLowerCase(); this.username = m[2] ?? ''; this.password = m[3] ?? '';
    this.hostname = (m[4] ?? '').toLowerCase();
    this.port = m[5] && !((m[5] === '443' && this.protocol === 'https:') || (m[5] === '80' && this.protocol === 'http:')) ? m[5] : '';
    const dily: string[] = [];
    for (const d of (m[6] || '/').split('/')) { if (d === '..') { if (dily.length > 1) dily.pop(); } else if (d !== '.') dily.push(d); }
    this.pathname = encodeURI(dily.join('/') || '/').replace(/%25([0-9a-f]{2})/gi, '%$1');
    this.search = m[7] && m[7] !== '?' ? m[7] : ''; this.hash = m[8] && m[8] !== '#' ? m[8] : '';
    this.searchParams = new Parametry(this.search);
    this.searchParams.zmena = () => { const q = this.searchParams.toString(); this.search = q ? `?${q}` : ''; };
  }
  get host() { return this.hostname + (this.port ? `:${this.port}` : ''); }
  get origin() { return /^https?:$/.test(this.protocol) ? `${this.protocol}//${this.host}` : 'null'; }
  get href() {
    const kdo = this.username ? `${this.username}${this.password ? `:${this.password}` : ''}@` : '';
    return `${this.protocol}${this.hostname ? `//${kdo}${this.host}` : ''}${this.pathname}${this.search}${this.hash}`;
  }
  toString() { return this.href; }
  toJSON() { return this.href; }
}
g.URLSearchParams ??= Parametry;
g.URL ??= Adresa;

/* ---------- přerušení a fetch ---------- */
class Signal {
  aborted = false; reason: any; private fn: any[] = []; onabort: any;
  addEventListener(_t: string, f: any) { this.fn.push(f); }
  removeEventListener(_t: string, f: any) { this.fn = this.fn.filter(x => x !== f); }
  prerus(duvod?: any) { if (this.aborted) return; this.aborted = true; this.reason = duvod ?? Object.assign(new Error('Přerušeno'), { name: 'AbortError' }); this.onabort?.(); this.fn.forEach(f => f()); }
  throwIfAborted() { if (this.aborted) throw this.reason; }
  ms = 0;
  static timeout(ms: number) { const s = new Signal(); s.ms = ms; g.setTimeout(() => s.prerus(Object.assign(new Error('Server neodpověděl včas'), { name: 'TimeoutError' })), ms); return s; }
}
g.AbortSignal ??= Signal;
g.AbortController ??= class { signal = new Signal(); abort(r?: any) { this.signal.prerus(r); } };

class Hlavicky {
  private m = new Map<string, string>();
  constructor(v?: any) {
    if (!v) return;
    const kusy: any = typeof v.entries === 'function' ? v.entries() : Array.isArray(v) ? v : Object.entries(v);
    for (const [k, x] of kusy) if (x !== undefined) this.m.set(String(k).toLowerCase(), String(x));
  }
  get(k: string) { return this.m.get(k.toLowerCase()) ?? null; }
  has(k: string) { return this.m.has(k.toLowerCase()); }
  set(k: string, v: any) { this.m.set(k.toLowerCase(), String(v)); }
  forEach(fn: any) { this.m.forEach((v, k) => fn(v, k, this)); }
  entries() { return this.m.entries(); }
  [Symbol.iterator]() { return this.entries(); }
}
g.Headers ??= Hlavicky;
class Odpoved {
  headers: Hlavicky; ok: boolean; bodyUsed = false; private telo: Buffer;
  constructor(telo: Buffer, public status: number, hl: any, public url: string) {
    this.telo = telo; this.headers = new Hlavicky(hl); this.ok = status >= 200 && status < 300;
  }
  get statusText() { return ''; }
  async text() { return this.telo.toString('utf8'); }
  async json() { return JSON.parse(this.telo.toString('utf8')); }
  async arrayBuffer() { return this.telo.buffer.slice(this.telo.byteOffset, this.telo.byteOffset + this.telo.length); }
  clone() { return new Odpoved(this.telo, this.status, this.headers, this.url); }
}
/* Formulář se soubory — jen to, co je potřeba k poslání obrázků modelu */
class Soubor { data: Buffer; type: string; constructor(kusy: any[], o: any = {}) { this.data = Buffer.concat(kusy.map(k => Buffer.from(k))); this.type = o.type ?? ''; } }
class Formular {
  private p: { k: string; v: any; jmeno?: string }[] = [];
  append(k: string, v: any, jmeno?: string) { this.p.push({ k, v, jmeno }); }
  telo(hranice: string): Buffer {
    const out: Buffer[] = [];
    for (const { k, v, jmeno } of this.p) {
      const je = v instanceof Soubor;
      out.push(Buffer.from(`--${hranice}\r\nContent-Disposition: form-data; name="${k}"${je ? `; filename="${jmeno ?? 'soubor'}"\r\nContent-Type: ${v.type || 'application/octet-stream'}` : ''}\r\n\r\n`));
      out.push(je ? v.data : Buffer.from(String(v)), Buffer.from('\r\n'));
    }
    return Buffer.concat([...out, Buffer.from(`--${hranice}--\r\n`)]);
  }
}
g.Blob ??= Soubor; g.FormData ??= Formular;
g.fetch = async (kam: any, o: any = {}) => {
  o.signal?.throwIfAborted?.();
  const hl: Record<string, string> = {};
  new Hlavicky(o.headers).forEach((v: string, k: string) => { hl[k] = v; });
  let telo: Buffer | null = null;
  if (o.body instanceof Parametry) { telo = Buffer.from(o.body.toString()); hl['content-type'] ??= 'application/x-www-form-urlencoded;charset=UTF-8'; }
  else if (o.body instanceof Formular) {
    const hranice = `quentino${Date.now()}${Math.random().toString(36).slice(2)}`;
    telo = o.body.telo(hranice); hl['content-type'] = `multipart/form-data; boundary=${hranice}`;
  } else if (typeof o.body === 'string') { telo = Buffer.from(o.body, 'utf8'); hl['content-type'] ??= 'text/plain;charset=UTF-8'; }
  else if (o.body) telo = Buffer.from(o.body as any);
  const prace = cekej('fetch', { url: String(kam?.href ?? kam), metoda: o.method ?? 'GET', hlavicky: hl, telo: telo ? telo.toString('base64') : null, presmerovat: o.redirect !== 'manual', cekat: o.signal?.ms || 0 });
  const stop = o.signal ? new Promise<never>((_, ne) => o.signal.addEventListener('abort', () => ne(o.signal.reason ?? new Error('Přerušeno')))) : null;
  const r = await (stop ? Promise.race([prace, stop]) : prace);
  return new Odpoved(Buffer.from(r.telo ?? '', 'base64'), r.status, r.hlavicky, r.url);
};
