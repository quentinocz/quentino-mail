/**
 * Vzhled akčního boxu u produktu — jedno CSS pro e-shop i náhled v aplikaci.
 *
 * Skript na e-shopu ho dostane dosazené (webscript.ts) a okno Texty na webu
 * ho použije pro živý náhled, takže to, co se nastaví, vypadá na webu stejně.
 * Navrženo od mobilu (Patrik, 30. 11.: „opět mobile first UI/UX"): přes celou
 * šířku, kód jako velké tlačítko na ťuknutí (min. 48 bodů na výšku), odpočet
 * v dlaždicích. Barvy jsou proměnné --qp-*, nastavují se u každé akce zvlášť.
 */
export const PROMO_CSS = '.q-promo{box-sizing:border-box;width:100%;margin:0;padding:16px 16px 14px;border:2px solid var(--qp-border);border-radius:6px;background:var(--qp-bg);color:var(--qp-fg);display:flex;flex-direction:column;gap:10px;text-align:left;line-height:1.4;font-size:15px}.q-promo *{box-sizing:border-box}.q-promo-badge{align-self:flex-start;background:var(--qp-accent);color:var(--qp-bg);font-weight:800;font-size:12px;letter-spacing:.06em;text-transform:uppercase;padding:3px 10px;border-radius:999px}.q-promo-title{font-weight:800;font-size:19px;line-height:1.25;margin:0;color:inherit}.q-promo-text{margin:0;opacity:.92}.q-promo-code{display:flex;align-items:stretch;border:2px dashed var(--qp-accent);border-radius:6px;overflow:hidden;cursor:pointer;background:transparent;color:inherit;padding:0;font:inherit;width:100%;min-height:48px;-webkit-tap-highlight-color:transparent}.q-promo-code b{flex:1;display:flex;align-items:center;justify-content:center;font-size:18px;letter-spacing:.12em;font-family:ui-monospace,Menlo,Consolas,monospace;padding:8px 10px;word-break:break-all}.q-promo-code span{display:flex;align-items:center;padding:0 14px;background:var(--qp-accent);color:var(--qp-bg);font-weight:700;font-size:14px;white-space:nowrap}.q-promo-count{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;font-size:13px}.q-promo-count>span{flex:1 0 100%;font-weight:600}.q-promo-count i{font-style:normal;display:inline-flex;flex-direction:column;align-items:center;min-width:46px;padding:5px 4px;border-radius:6px;background:rgba(127,127,127,.2)}.q-promo-count i b{font-size:18px;line-height:1.1;font-variant-numeric:tabular-nums;color:var(--qp-accent)}.q-promo-count i small{font-size:10px;text-transform:uppercase;opacity:.8}.q-promo-link{align-self:flex-start;color:var(--qp-accent);font-weight:700;text-decoration:underline;text-underline-offset:3px}@media (min-width:768px){.q-promo{padding:18px 20px}.q-promo-count>span{flex:0 0 auto}.q-promo-code{width:auto;align-self:flex-start;min-width:300px}}';

/** Předvolby vzhledu: pozadí, písmo, zvýraznění (kód, odpočet, štítek), okraj, ikona. */
export const PROMO_LOOKS = {
  blackfriday: { nazev: 'Black Friday', bg: '#111111', fg: '#ffffff', accent: '#ffd400', border: '#111111', icon: '🖤' },
  vanoce: { nazev: 'Vánoce', bg: '#7f1d1d', fg: '#fff7ed', accent: '#fcd34d', border: '#14532d', icon: '🎄' },
  sleva: { nazev: 'Sleva', bg: '#fff4e5', fg: '#1f1f1f', accent: '#d9480f', border: '#f59f00', icon: '🏷️' },
  info: { nazev: 'Informace', bg: '#f1f5f9', fg: '#1e293b', accent: '#2563eb', border: '#94a3b8', icon: 'ℹ️' }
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
}, lang: 'cz' | 'sk' | 'en' = 'cz'): string {
  const barva = (v: string, z: string) => (HEX.test(v) ? v : z);
  const copy = { cz: 'Kopírovat', sk: 'Kopírovať', en: 'Copy' }[lang];
  const units = { cz: ['dny', 'hod', 'min', 's'], sk: ['dni', 'hod', 'min', 's'], en: ['days', 'hrs', 'min', 'sec'] }[lang];
  const casti: string[] = [];
  if (p.badge) casti.push(`<span class="q-promo-badge">${esc(p.badge)}</span>`);
  if (p.title) casti.push(`<p class="q-promo-title">${esc((p.icon ? p.icon + ' ' : '') + p.title)}</p>`);
  if (p.text) casti.push(`<p class="q-promo-text">${rich(p.text)}</p>`);
  if (p.code) casti.push(`<button type="button" class="q-promo-code"><b>${esc(p.code)}</b><span>${copy}</span></button>`);
  if (p.odpocet !== null && p.odpocet > 0) {
    const s = Math.floor(p.odpocet / 1000);
    const vals = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
    const tiles = vals.map((v, i) => (i === 0 && v === 0 ? ''
      : `<i><b>${i === 0 ? v : String(v).padStart(2, '0')}</b><small>${units[i]}</small></i>`)).join('');
    casti.push(`<div class="q-promo-count">${p.countLabel ? `<span>${esc(p.countLabel)}</span>` : ''}${tiles}</div>`);
  }
  if (p.linkText) casti.push(`<a class="q-promo-link" href="#">${esc(p.linkText)} →</a>`);
  const vars = `--qp-bg:${barva(p.bg, '#fff4e5')};--qp-fg:${barva(p.fg, '#1f1f1f')};--qp-accent:${barva(p.accent, '#d9480f')};`
    + `--qp-border:${barva(p.border, '#f59f00')}`;
  return `<section class="q-promo" style="${vars}">${casti.join('')}</section>`;
}
