/**
 * Nejmenší možný IMAP klient — jen pro čtení doručené pošty.
 *
 * Knihovna `imapflow`, kterou používá aplikace na počítači, se v prostředí
 * Supabase zasekává na větších zprávách (postalsys/imapflow#401), proto
 * vlastní nad `Deno.connectTls`. Schránka se otevírá příkazem EXAMINE a těla
 * se čtou přes BODY.PEEK — hlídač nikdy nic neoznačí za přečtené.
 */
const enc = new TextEncoder();
/** Bajty 1:1 na znaky; na skutečnou znakovou sadu se převádí až v mime.ts */
export function latin(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return s;
}

export interface Odpoved { radky: string[]; literaly: Uint8Array[][] }
export class ChybaPrihlaseni extends Error {}

export class Imap {
  private buf = new Uint8Array(0);
  private cislo = 0;
  private hodiny: ReturnType<typeof setTimeout>;
  private vyprsel = false;
  private constructor(private conn: Deno.Conn, limitMs: number) {
    this.hodiny = setTimeout(() => { this.vyprsel = true; try { this.conn.close(); } catch { /* zavřeno */ } }, limitMs);
  }

  static async pripoj(host: string, port: number, tls: boolean, limitMs = 45_000): Promise<{ imap: Imap; pozdrav: string }> {
    const spoj: Promise<Deno.Conn> = tls ? Deno.connectTls({ hostname: host, port }) : Deno.connect({ hostname: host, port });
    let cas: ReturnType<typeof setTimeout> | undefined;
    const conn = await Promise.race([
      spoj,
      new Promise<never>((_, ne) => { cas = setTimeout(() => ne(new Error(`Server ${host}:${port} neodpovídá`)), 15_000); })
    ]).finally(() => clearTimeout(cas));
    const imap = new Imap(conn, limitMs);
    const pozdrav = (await imap.radek()).text;
    if (!/^\* (OK|PREAUTH)/i.test(pozdrav)) { imap.zavri(); throw new Error(`Server odmítl spojení: ${pozdrav.slice(0, 120)}`); }
    if (!tls) {
      await imap.prikaz('STARTTLS');
      imap.conn = await Deno.startTls(imap.conn as Deno.TcpConn, { hostname: host });
    }
    return { imap, pozdrav };
  }

  private async nacti(): Promise<void> {
    const kus = new Uint8Array(32_768);
    let n: number | null = null;
    try { n = await this.conn.read(kus); } catch (e) { if (!this.vyprsel) throw e; }
    if (n === null) throw new Error(this.vyprsel ? 'Poštovní server odpovídá příliš pomalu' : 'Poštovní server ukončil spojení');
    const novy = new Uint8Array(this.buf.length + n);
    novy.set(this.buf); novy.set(kus.subarray(0, n), this.buf.length);
    this.buf = novy;
  }

  private async bajty(n: number): Promise<Uint8Array> {
    const casti: Uint8Array[] = [];
    let mam = 0;
    while (mam < n) {
      if (!this.buf.length) await this.nacti();
      const vzit = this.buf.subarray(0, Math.min(n - mam, this.buf.length));
      casti.push(vzit); mam += vzit.length;
      this.buf = this.buf.subarray(vzit.length);
    }
    const out = new Uint8Array(n);
    let i = 0;
    for (const c of casti) { out.set(c, i); i += c.length; }
    return out;
  }

  /** Jeden logický řádek odpovědi i s vloženými literály `{n}`. */
  private async radek(): Promise<{ text: string; literaly: Uint8Array[] }> {
    let text = '';
    const literaly: Uint8Array[] = [];
    for (;;) {
      let i: number;
      while ((i = this.buf.indexOf(10)) < 0) await this.nacti();
      const cast = latin(this.buf.subarray(0, i)).replace(/\r$/, '');
      this.buf = this.buf.subarray(i + 1);
      const lit = /\{(\d+)\}$/.exec(cast);
      if (!lit) return { text: text + cast, literaly };
      text += cast.slice(0, lit.index) + '\u0000';
      literaly.push(await this.bajty(Number(lit[1])));
    }
  }

  private async posli(s: Uint8Array): Promise<void> {
    let i = 0;
    while (i < s.length) i += await this.conn.write(s.subarray(i));
  }

  /** `argumenty` jdou jako literály — heslo tak smí obsahovat cokoli. */
  async prikaz(text: string, argumenty: string[] = []): Promise<Odpoved> {
    const znacka = `h${++this.cislo}`;
    let casti = `${znacka} ${text}`;
    const out: Odpoved = { radky: [], literaly: [] };
    const cti = async (): Promise<'dal' | 'konec'> => {
      for (;;) {
        const r = await this.radek();
        if (r.text.startsWith('+')) return 'dal';
        if (r.text.startsWith(`${znacka} `)) {
          const stav = r.text.slice(znacka.length + 1);
          if (!/^OK/i.test(stav)) throw new Error(stav.replace(/[\r\n]/g, ' ').slice(0, 160));
          return 'konec';
        }
        out.radky.push(r.text); out.literaly.push(r.literaly);
      }
    };
    for (const a of argumenty) {
      const b = enc.encode(a);
      await this.posli(enc.encode(`${casti} {${b.length}}\r\n`));
      if (await cti() !== 'dal') throw new Error('Nečekaná odpověď poštovního serveru');
      await this.posli(b);
      casti = '';
    }
    await this.posli(enc.encode(`${casti}\r\n`));
    await cti();
    return out;
  }

  async prihlas(user: string, heslo: string): Promise<void> {
    try { await this.prikaz('LOGIN', [user, heslo]); } catch (e) {
      const m = (e as Error).message;
      if (/^NO/i.test(m)) throw new ChybaPrihlaseni(`Přihlášení odmítnuto: ${m.slice(3)}`);
      throw e;
    }
  }

  async otevri(): Promise<{ uidValidity: number; uidNext: number }> {
    const { radky } = await this.prikaz('EXAMINE INBOX');
    const vse = radky.join('\n');
    return {
      uidValidity: Number(/UIDVALIDITY (\d+)/i.exec(vse)?.[1] ?? 0),
      uidNext: Number(/UIDNEXT (\d+)/i.exec(vse)?.[1] ?? 0)
    };
  }

  /** Nepřečtené zprávy s číslem větším než `od`. */
  async noveUid(od: number): Promise<number[]> {
    const { radky } = await this.prikaz(`UID SEARCH UID ${od + 1}:* UNSEEN`);
    // `n:*` vrací vždycky aspoň poslední zprávu, i když je číslo menší než n
    return radky.filter(r => /^\* SEARCH/i.test(r)).flatMap(r => (r.match(/\d+/g) ?? []).map(Number))
      .filter(u => u > od).sort((a, b) => a - b);
  }

  private async stahni(uid: string, co: string): Promise<Map<number, Uint8Array>> {
    const { radky, literaly } = await this.prikaz(`UID FETCH ${uid} (UID ${co})`);
    const out = new Map<number, Uint8Array>();
    radky.forEach((r, i) => {
      const u = /UID (\d+)/i.exec(r);
      if (u && literaly[i].length) out.set(Number(u[1]), literaly[i][0]);
    });
    return out;
  }

  hlavicky(uid: number[]): Promise<Map<number, Uint8Array>> {
    return this.stahni(uid.join(','), 'BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE MESSAGE-ID)]');
  }

  async telo(uid: number, nejvys = 300_000): Promise<Uint8Array | null> {
    return (await this.stahni(String(uid), `BODY.PEEK[]<0.${nejvys}>`)).get(uid) ?? null;
  }

  zavri(): void {
    clearTimeout(this.hodiny);
    try { this.conn.close(); } catch { /* už je zavřené */ }
  }
}
