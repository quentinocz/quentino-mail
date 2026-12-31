/** Rozbor hlaviček a těla zprávy — jen tolik, kolik potřebuje upozornění. */
import { latin } from './imap.ts';

const naBajty = (s: string) => Uint8Array.from(s, z => z.charCodeAt(0) & 255);

function dekoduj(b: Uint8Array, sada: string): string {
  try { return new TextDecoder(sada || 'utf-8').decode(b); } catch { return new TextDecoder('utf-8').decode(b); }
}
function base64(s: string): Uint8Array {
  const cisty = s.replace(/[^A-Za-z0-9+/]/g, '');
  // Uříznutá zpráva může skončit uprostřed čtveřice
  try { return naBajty(atob(cisty.slice(0, cisty.length - (cisty.length % 4 === 1 ? 1 : 0)))); } catch { return new Uint8Array(0); }
}
const qp = (s: string) => naBajty(s.replace(/=\r?\n/g, '').replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))));

/** `=?utf-8?B?…?=` → text. Sousední části se spojují po bajtech, znak bývá rozdělený. */
export function hlavicka(v: string): string {
  const bez = v.replace(/(=\?[^?]+\?[BQ]\?[^?]*\?=)\s+(?==\?)/gi, '$1');
  const hotovo = bez.replace(/(?:=\?[^?]+\?[BQ]\?[^?]*\?=)+/gi, shluk => {
    let out = ''; let sada = ''; let sber: number[] = [];
    const ven = () => { if (sber.length) out += dekoduj(Uint8Array.from(sber), sada); sber = []; };
    for (const m of shluk.matchAll(/=\?([^?]+)\?([BQ])\?([^?]*)\?=/gi)) {
      const s = m[1].split('*')[0].toLowerCase();
      if (s !== sada) { ven(); sada = s; }
      sber.push(...(m[2].toUpperCase() === 'B' ? base64(m[3]) : qp(m[3].replace(/_/g, ' '))));
    }
    ven();
    return out;
  });
  // Hlavička poslaná rovnou v UTF-8, bez kódování
  return hotovo === v && /[\u0080-\u00ff]/.test(v) ? dekoduj(naBajty(v), 'utf-8') : hotovo;
}

export function hlavicky(b: Uint8Array | string): Record<string, string> {
  const text = (typeof b === 'string' ? b : latin(b)).split(/\r?\n\r?\n/)[0].replace(/\r?\n[ \t]+/g, ' ');
  const out: Record<string, string> = {};
  for (const r of text.split(/\r?\n/)) {
    const i = r.indexOf(':');
    if (i > 0) out[r.slice(0, i).toLowerCase()] ??= r.slice(i + 1).trim();
  }
  return out;
}

export function adresa(v: string): { jmeno: string; email: string } {
  const m = /^(.*?)<([^>]*)>/.exec(v);
  if (!m) return { jmeno: '', email: v.trim().split(/[,\s]/)[0] };
  return { jmeno: hlavicka(m[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1')).trim(), email: m[2].trim() };
}

/** HTML a text zprávy; přílohy se přeskočí. */
export function telo(b: Uint8Array): { html: string | null; text: string | null } {
  const out = { html: null as string | null, text: null as string | null };
  const projdi = (cast: string, hloubka: number) => {
    const konec = /\r?\n\r?\n/.exec(cast);
    if (!konec || hloubka > 6) return;
    const h = hlavicky(cast);
    const obsah = cast.slice(konec.index + konec[0].length);
    const typ = h['content-type'] ?? 'text/plain';
    const hranice = /boundary="?([^";]+)"?/i.exec(typ)?.[1];
    if (/^multipart\//i.test(typ) && hranice) {
      for (const kus of `\r\n${obsah}`.split(`\n--${hranice}`).slice(1)) {
        if (!kus.startsWith('--')) projdi(kus.replace(/^[^\n]*\r?\n/, ''), hloubka + 1);
      }
      return;
    }
    if (/^attachment/i.test(h['content-disposition'] ?? '')) return;
    const druh = /^text\/html/i.test(typ) ? 'html' : /^text\/plain/i.test(typ) ? 'text' : null;
    if (!druh || out[druh] !== null) return;
    const kod = (h['content-transfer-encoding'] ?? '').toLowerCase();
    const bajty = kod === 'base64' ? base64(obsah) : kod === 'quoted-printable' ? qp(obsah) : naBajty(obsah);
    out[druh] = dekoduj(bajty, /charset="?([^";\s]+)"?/i.exec(typ)?.[1] ?? 'utf-8');
  };
  projdi(latin(b), 0);
  return out;
}
