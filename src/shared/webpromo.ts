/**
 * Vzhled akčního boxu u produktu — jedno CSS pro e-shop i náhled v aplikaci.
 *
 * Skript na e-shopu ho dostane dosazené (webscript.ts) a okno Texty na webu
 * ho použije pro živý náhled, takže to, co se nastaví, vypadá na webu stejně.
 * Navrženo od mobilu (Patrik, 30. 11.: „opět mobile first UI/UX"): přes celou
 * šířku, kód jako velké tlačítko na ťuknutí (min. 48 bodů na výšku), odpočet
 * v dlaždicích. Barvy jsou proměnné --qp-*, nastavují se u každé akce zvlášť.
 */
export const PROMO_CSS = '.q-promo{box-sizing:border-box;width:100%;margin:0;padding:16px 16px 14px;border:2px solid var(--qp-border);border-radius:6px;background:var(--qp-bg);color:var(--qp-fg);display:flex;flex-direction:column;gap:10px;text-align:left;line-height:1.4;font-size:15px}.q-promo *{box-sizing:border-box}.q-promo-hlava{display:flex;flex-direction:column;align-items:flex-start;gap:10px;min-width:0}.q-promo-badge{align-self:flex-start;background:var(--qp-accent);color:var(--qp-bg);font-weight:800;font-size:12px;letter-spacing:.06em;text-transform:uppercase;padding:3px 10px;border-radius:999px;white-space:nowrap}.q-promo-title{font-weight:800;font-size:19px;line-height:1.25;margin:0;color:inherit}.q-promo-text{margin:0;opacity:.92}.q-promo-radek{display:flex;flex-direction:column;gap:10px}.q-promo-code{display:flex;align-items:stretch;border:2px dashed var(--qp-accent);border-radius:6px;overflow:hidden;cursor:pointer;background:transparent;color:inherit;padding:0;font:inherit;width:100%;min-height:48px;-webkit-tap-highlight-color:transparent}.q-promo-code b{flex:1;display:flex;align-items:center;justify-content:center;font-size:18px;letter-spacing:.12em;font-family:ui-monospace,Menlo,Consolas,monospace;padding:8px 10px;word-break:break-all}.q-promo-code span{display:flex;align-items:center;padding:0 14px;background:var(--qp-accent);color:var(--qp-bg);font-weight:700;font-size:14px;white-space:nowrap}.q-promo-count{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;font-size:13px}.q-promo-count>span{flex:1 0 100%;font-weight:600}.q-promo-count i{font-style:normal;display:inline-flex;flex-direction:column;align-items:center;min-width:46px;padding:5px 4px;border-radius:6px;background:rgba(127,127,127,.2)}.q-promo-count i b{font-size:18px;line-height:1.1;font-variant-numeric:tabular-nums;color:var(--qp-accent)}.q-promo-count i small{font-size:10px;text-transform:uppercase;opacity:.8}.q-promo-cas{display:none;font-weight:800;font-variant-numeric:tabular-nums;color:var(--qp-accent);white-space:nowrap}.q-promo-link{align-self:flex-start;color:var(--qp-accent);font-weight:700;text-decoration:underline;text-underline-offset:3px}.q-promo--kompakt{padding:10px 12px;gap:7px;font-size:14px}.q-promo--kompakt .q-promo-hlava{flex-direction:row;flex-wrap:wrap;align-items:center;gap:4px 8px}.q-promo--kompakt .q-promo-title{font-size:16px}.q-promo--kompakt .q-promo-badge{font-size:11px;padding:2px 8px}.q-promo--kompakt .q-promo-text{font-size:13.5px}.q-promo--kompakt .q-promo-radek{flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px 12px}.q-promo--kompakt .q-promo-code{width:auto;flex:1 1 150px;min-height:42px}.q-promo--kompakt .q-promo-code b{font-size:15px;padding:6px 8px}.q-promo--kompakt .q-promo-code span{padding:0 10px;font-size:13px}.q-promo--pruh{flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 10px;padding:8px 10px 8px 12px;font-size:13.5px;border-width:1px}.q-promo--pruh .q-promo-hlava{flex-direction:row;flex-wrap:wrap;align-items:center;gap:3px 8px;flex:1 1 150px}.q-promo--pruh .q-promo-title{font-size:14.5px;line-height:1.3}.q-promo--pruh .q-promo-badge{font-size:10.5px;padding:2px 7px}.q-promo--pruh .q-promo-text{display:none}.q-promo--pruh .q-promo-radek{flex-direction:row;flex-wrap:wrap;align-items:center;gap:6px 10px;flex:0 1 auto}.q-promo--pruh .q-promo-code{width:auto;min-height:40px;border-width:1.5px}.q-promo--pruh .q-promo-code b{font-size:14px;padding:4px 8px;letter-spacing:.08em}.q-promo--pruh .q-promo-code span{padding:0 9px;font-size:12.5px}.q-promo--pruh .q-promo-count>span{display:none}.q-promo--pruh .q-promo-cas::before{content:"\\23F1\\FE0E  ";font-weight:400}.q-promo--pruh .q-promo-link{flex:0 0 auto;font-size:13px}.q-promo--kompakt .q-promo-count i,.q-promo--pruh .q-promo-count i{display:none!important}.q-promo--kompakt .q-promo-cas,.q-promo--pruh .q-promo-cas{display:inline;font-size:15px}.q-promo{position:relative;overflow:hidden;isolation:isolate}.q-promo>*{position:relative;z-index:1}.q-promo>.q-promo-deco{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden;opacity:var(--qp-deco-o,.25)}.q-promo-deco span{position:absolute;line-height:1;-webkit-user-select:none;user-select:none}.q-promo-deco--fall span{animation:qpPad var(--d,9s) linear var(--z,0s) infinite}@keyframes qpPad{0%{top:-14%;transform:translateX(0) rotate(0)}50%{transform:translateX(var(--s,8px)) rotate(var(--r,90deg))}100%{top:110%;transform:translateX(0) rotate(0)}}@media (prefers-reduced-motion:reduce){.q-promo-deco--fall span{animation:none}}.q-promo--stred{text-align:center}.q-promo--stred .q-promo-hlava{align-items:center;justify-content:center}.q-promo--stred .q-promo-badge,.q-promo--stred .q-promo-link{align-self:center}.q-promo--stred .q-promo-radek{justify-content:center;align-items:center}.q-promo--stred .q-promo-count{justify-content:center}.q-promo--stred.q-promo--plne .q-promo-radek{align-items:stretch}.q-promo--kompakt .q-promo-count{flex-direction:row;flex-wrap:nowrap;align-items:baseline;gap:6px;padding:7px 12px;border-radius:999px;background:rgba(127,127,127,.22);line-height:1.2}.q-promo--kompakt .q-promo-count>span{flex:0 0 auto;font-size:12.5px;font-weight:600;opacity:.9}.q-promo--pruh.q-promo--stred{text-align:left}.q-promo--pruh.q-promo--stred .q-promo-hlava{justify-content:flex-start}.q-promo--pruh.q-promo--stred .q-promo-badge{align-self:center}.q-promo--kompakt .q-promo-text{font-size:14px;line-height:1.45}@media (min-width:768px){.q-promo--plne{padding:18px 20px}.q-promo-count>span{flex:0 0 auto}.q-promo--plne .q-promo-code{width:auto;align-self:flex-start;min-width:300px}}';

/** Předvolby vzhledu: pozadí, písmo, zvýraznění (kód, odpočet, štítek), okraj, ikona. */
export const PROMO_LOOKS = {
  blackfriday: { nazev: 'Black Friday', bg: '#111111', fg: '#ffffff', accent: '#ffd400', border: '#111111', icon: '🖤', deco: '', decoMotion: 'static' },
  vanoce: { nazev: 'Vánoce', bg: '#7f1d1d', fg: '#fff7ed', accent: '#fcd34d', border: '#14532d', icon: '🎄', deco: '❄️', decoMotion: 'fall' },
  sleva: { nazev: 'Sleva', bg: '#fff4e5', fg: '#1f1f1f', accent: '#d9480f', border: '#f59f00', icon: '🏷️', deco: '', decoMotion: 'static' },
  info: { nazev: 'Informace', bg: '#f1f5f9', fg: '#1e293b', accent: '#2563eb', border: '#94a3b8', icon: 'ℹ️', deco: '', decoMotion: 'static' }
} as const;
export type PromoLook = keyof typeof PROMO_LOOKS;

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = (t: string) => esc(t).split('**').map((one, i) => (i % 2 ? `<strong>${one}</strong>` : one)).join('');
const HEX = /^#[0-9a-f]{6}$/i;

/**
 * Náhled boxu jako HTML — stejné třídy a CSS jako na e-shopu. Jen pro okno
 * aplikace (náhled v rámečku s šířkou telefonu); e-shop si box skládá sám.
 */
export function promoHtml(p: {
  bg: string; fg: string; accent: string; border: string; icon: string;
  badge: string; title: string; text: string; code: string; countLabel: string; linkText: string;
  odpocet: number | null;
  layout?: 'plne' | 'kompakt' | 'pruh';
  align?: 'left' | 'center';
  deco?: string;
  decoOpacity?: number;
  decoMotion?: 'static' | 'fall';
}, lang: 'cz' | 'sk' | 'en' = 'cz'): string {
  const barva = (v: string, z: string) => (HEX.test(v) ? v : z);
  const copy = { cz: 'Kopírovat', sk: 'Kopírovať', en: 'Copy' }[lang];
  const units = { cz: ['dny', 'hod', 'min', 's'], sk: ['dni', 'hod', 'min', 's'], en: ['days', 'hrs', 'min', 'sec'] }[lang];
  const casti: string[] = [];
  const hlava: string[] = [];
  if (p.badge) hlava.push(`<span class="q-promo-badge">${esc(p.badge)}</span>`);
  if (p.title) hlava.push(`<p class="q-promo-title">${esc((p.icon ? p.icon + ' ' : '') + p.title)}</p>`);
  if (hlava.length) casti.push(`<div class="q-promo-hlava">${hlava.join('')}</div>`);
  if (p.text) casti.push(`<p class="q-promo-text">${rich(p.text)}</p>`);
  const radek: string[] = [];
  if (p.code) radek.push(`<button type="button" class="q-promo-code"><b>${esc(p.code)}</b><span>${copy}</span></button>`);
  if (p.odpocet !== null && p.odpocet > 0) {
    const s = Math.floor(p.odpocet / 1000);
    const vals = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
    const dva = (n: number) => String(n).padStart(2, '0');
    const tiles = vals.map((v, i) => (i === 0 && v === 0 ? ''
      : `<i><b>${i === 0 ? v : dva(v)}</b><small>${units[i]}</small></i>`)).join('');
    const cas = odpocetText(vals);
    radek.push(`<div class="q-promo-count">${p.countLabel ? `<span>${esc(p.countLabel)}</span>` : ''}${tiles}<b class="q-promo-cas">${cas}</b></div>`);
  }
  if (radek.length) casti.push(`<div class="q-promo-radek">${radek.join('')}</div>`);
  if (p.linkText) casti.push(`<a class="q-promo-link" href="#">${esc(p.linkText)} →</a>`);
  const vars = `--qp-bg:${barva(p.bg, '#fff4e5')};--qp-fg:${barva(p.fg, '#1f1f1f')};--qp-accent:${barva(p.accent, '#d9480f')};`
    + `--qp-border:${barva(p.border, '#f59f00')}`;
  const layout = p.layout === 'kompakt' || p.layout === 'pruh' ? p.layout : 'plne';
  const stred = p.align === 'left' ? '' : ' q-promo--stred';
  return `<section class="q-promo q-promo--${layout}${stred}" style="${vars}">${decoHtml(p.deco ?? '', p.decoOpacity ?? 0.25, p.decoMotion ?? 'static')}${casti.join('')}</section>`;
}

/** Odpočet jedním řádkem „22d 10h 20m 26s" — stejně jako skript na e-shopu (odpocetText). */
export function odpocetText(vals: number[]): string {
  const dva = (n: number) => String(n).padStart(2, '0');
  const out: string[] = [];
  if (vals[0] > 0) out.push(`${vals[0]}d`);
  if (vals[0] > 0 || vals[1] > 0) out.push(`${out.length ? dva(vals[1]) : vals[1]}h`);
  out.push(`${out.length ? dva(vals[2]) : vals[2]}m`);
  out.push(`${dva(vals[3])}s`);
  return out.join(' ');
}

/** Dekorace v pozadí — stejné rozmístění jako ve skriptu na e-shopu (promoDeco). */
export function decoHtml(deco: string, opacity: number, motion: 'static' | 'fall'): string {
  const text = String(deco || '').trim();
  if (!text) return '';
  let kusy: string[] = [];
  try {
    const Seg = (Intl as any).Segmenter;
    if (Seg) for (const one of new Seg(undefined, { granularity: 'grapheme' }).segment(text)) if (one.segment.trim()) kusy.push(one.segment);
  } catch { kusy = []; }
  if (!kusy.length) kusy = [text];
  const pada = motion === 'fall';
  let seme = 7;
  for (let i = 0; i < text.length; i++) seme = (seme * 31 + text.charCodeAt(i)) % 2147483647;
  const nahoda = () => { seme = (seme * 16807) % 2147483647; return seme / 2147483647; };
  const pocet = pada ? 16 : 12;
  const spany: string[] = [];
  for (let k = 0; k < pocet; k++) {
    const left = (((k + nahoda() * 0.8) / pocet) * 100).toFixed(1);
    const top = (nahoda() * 92).toFixed(1);
    const size = Math.round(12 + nahoda() * 16);
    let styl = `left:${left}%;top:${top}%;font-size:${size}px;`;
    if (pada) {
      styl += `--d:${(7 + nahoda() * 7).toFixed(1)}s;--z:${(-nahoda() * 14).toFixed(1)}s;`
        + `--s:${Math.round((nahoda() - 0.5) * 30)}px;--r:${Math.round((nahoda() - 0.5) * 240)}deg;`;
    } else {
      styl += `transform:rotate(${Math.round((nahoda() - 0.5) * 40)}deg);`;
    }
    spany.push(`<span style="${styl}">${esc(kusy[k % kusy.length])}</span>`);
  }
  const o = opacity >= 0.05 && opacity <= 0.8 ? opacity : 0.25;
  return `<div class="q-promo-deco${pada ? ' q-promo-deco--fall' : ''}" aria-hidden="true" style="--qp-deco-o:${o}">${spany.join('')}</div>`;
}
