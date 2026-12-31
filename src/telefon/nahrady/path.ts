const srovnej = (p: string) => {
  const abs = p.startsWith('/');
  const out: string[] = [];
  for (const d of p.split('/')) { if (!d || d === '.') continue; if (d === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..'); } else out.push(d); }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.');
};
export const sep = '/';
export const normalize = srovnej;
export const join = (...p: string[]) => srovnej(p.filter(Boolean).join('/'));
export const resolve = (...p: string[]) => { let r = ''; for (const x of p) r = x.startsWith('/') ? x : `${r}/${x}`; return srovnej(r); };
export const dirname = (p: string) => srovnej(p).replace(/\/[^/]*$/, '') || '/';
export const basename = (p: string, ext = '') => { const b = p.replace(/\/+$/, '').split('/').pop() ?? ''; return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; };
export const extname = (p: string) => basename(p).match(/.(\.[^.]*)$/)?.[1] ?? '';
export const isAbsolute = (p: string) => p.startsWith('/');
export default { sep, normalize, join, resolve, dirname, basename, extname, isAbsolute };
