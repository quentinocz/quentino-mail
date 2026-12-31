import { h, rozbal } from '../most';
const s = (akce: string, cesta: any, data = '') => rozbal(h.soubor(akce, String(cesta), data));
const jakoText = (o: any) => (typeof o === 'string' ? o : o?.encoding);
export const existsSync = (p: any) => { try { return !!s('je', p); } catch { return false; } };
export const readFileSync = (p: any, o?: any): any => {
  const b = Buffer.from(s('cti', p), 'base64');
  return jakoText(o) ? b.toString(jakoText(o)) : b;
};
export const writeFileSync = (p: any, d: any, o?: any) => { s('pis', p, (typeof d === 'string' ? Buffer.from(d, (jakoText(o) ?? 'utf8') as any) : Buffer.from(d)).toString('base64')); };
export const mkdirSync = (p: any) => { s('slozka', p); };
export const readdirSync = (p: any): string[] => s('vypis', p);
export const unlinkSync = (p: any) => { s('smaz', p); };
export const rmSync = (p: any) => { try { s('smaz', p); } catch { /* není */ } };
export const renameSync = (a: any, b: any) => { s('presun', a, String(b)); };
export const copyFileSync = (a: any, b: any) => { s('kopie', a, String(b)); };
export const chmodSync = () => {};
export const statSync = (p: any) => {
  const r = s('stav', p);
  return { size: r.velikost, mtimeMs: r.zmeneno, mtime: new Date(r.zmeneno), isFile: () => !r.slozka, isDirectory: () => r.slozka };
};
export default { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, rmSync, renameSync, copyFileSync, chmodSync, statSync };
