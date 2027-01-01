import { h, rozbal } from '../most';
const vola = (akce: string, v: any) => rozbal(h.sifra(akce, JSON.stringify(v)));
const buf = (d: any, kod?: any) => (typeof d === 'string' ? Buffer.from(d, kod ?? 'utf8') : Buffer.from(d));
class Sber {
  protected kusy: Buffer[] = [];
  update(d: any, kod?: any): any { this.kusy.push(buf(d, kod)); return this; }
  protected data() { return Buffer.concat(this.kusy).toString('base64'); }
}
class Otisk extends Sber {
  constructor(private alg: string, private klic?: string) { super(); }
  digest(tvar?: any): any {
    const b = Buffer.from(vola('otisk', { alg: this.alg, data: this.data(), klic: this.klic }), 'base64');
    return tvar ? b.toString(tvar) : b;
  }
}
/** Šifra se počítá až v `final` — volající kusy stejně spojuje dohromady */
class Sifra extends Sber {
  private znacka = Buffer.alloc(0);
  constructor(private smer: 'zamkni' | 'odemkni', private klic: string, private iv: string) { super(); }
  override update(d: any, kod?: any): any { super.update(d, kod); return Buffer.alloc(0); }
  setAuthTag(t: any) { this.znacka = Buffer.from(t); return this; }
  getAuthTag() { return this.znacka; }
  final() {
    const r = vola(this.smer, { klic: this.klic, iv: this.iv, data: this.data(), znacka: this.znacka.toString('base64') });
    if (this.smer === 'zamkni') this.znacka = Buffer.from(r.znacka, 'base64');
    return Buffer.from(r.data, 'base64');
  }
}
const jenGcm = (alg: string) => { if (alg !== 'aes-256-gcm') throw new Error(`Šifru ${alg} telefon neumí.`); };
export const createHash = (alg: string) => new Otisk(alg);
export const createHmac = (alg: string, klic: any) => new Otisk(alg, buf(klic).toString('base64'));
export const createCipheriv = (alg: string, klic: any, iv: any) => { jenGcm(alg); return new Sifra('zamkni', buf(klic).toString('base64'), buf(iv).toString('base64')); };
export const createDecipheriv = (alg: string, klic: any, iv: any) => { jenGcm(alg); return new Sifra('odemkni', buf(klic).toString('base64'), buf(iv).toString('base64')); };
export const scryptSync = (heslo: any, sul: any, delka: number) => Buffer.from(vola('scrypt', { heslo: buf(heslo).toString('utf8'), sul: buf(sul).toString('base64'), delka }), 'base64');
export const randomBytes = (n: number) => Buffer.from(vola('nahoda', { n }), 'base64');
export const randomUUID = () => {
  const b = randomBytes(16); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const x = b.toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
};
/**
 * Podpis RSA (klíč servisního účtu Google). Telefon bere klíč ve tvaru
 * PKCS#1, Google ho dává v PKCS#8 — vnitřek se vyjme tady.
 */
function klicRsa(pem: string): Buffer {
  const der = Buffer.from(pem.replace(/-----[^-]+-----|\s+/g, ''), 'base64');
  if (/BEGIN RSA PRIVATE KEY/.test(pem)) return der;
  let i = 0;
  const kus = (znacka: number) => {
    if (der[i] !== znacka) throw new Error('Soukromý klíč má neznámý tvar.');
    i++;
    let n = der[i++];
    if (n & 0x80) { let k = n & 0x7f; n = 0; while (k--) n = n * 256 + der[i++]; }
    return n;
  };
  kus(0x30);
  const verze = kus(0x02); i += verze;
  const alg = kus(0x30); i += alg;
  const n = kus(0x04);
  return der.subarray(i, i + n) as Buffer;
}
class Podpis extends Sber {
  sign(klic: any, tvar?: any): any {
    const b = Buffer.from(vola('podpis', { klic: klicRsa(String(klic?.key ?? klic)).toString('base64'), data: this.data() }), 'base64');
    return tvar ? b.toString(tvar) : b;
  }
}
export const createSign = (alg: string) => { if (!/^(rsa-)?sha256$/i.test(alg)) throw new Error(`Podpis ${alg} telefon neumí.`); return new Podpis(); };
export default { createHash, createSign, createHmac, createCipheriv, createDecipheriv, scryptSync, randomBytes, randomUUID };
