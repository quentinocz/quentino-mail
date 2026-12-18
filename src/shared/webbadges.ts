/**
 * Odznaky u dopravců v košíku („🎄 Doručíme do Vánoc", „Nejrychlejší"…).
 *
 * Jedno CSS pro e-shop i náhled v aplikaci — skript na webu ho dostane
 * dosazené (webscript.ts), okno Texty na webu ho použije v náhledu, takže
 * to, co se nastaví, vypadá na webu stejně.
 *
 * Navrženo od mobilu (Patrik, 18. 12.: „nezapomeň na mobile-first design"):
 * na telefonu je řádek dopravce úzký (logo se schovává, poznámka jde pod
 * název), proto odznak leží **pod názvem** na vlastním řádku, smí se zalomit
 * a nikdy nepřeteče do sloupce s cenou. Víc odznaků se skládá vedle sebe
 * a zalamuje. Barevný je jen krátký štítek (12 px tučně); dovětek („při
 * objednání do 19. 12.") stojí vedle něj tlumeně — kdyby byl uvnitř,
 * štítek by se na telefonu roztáhl přes celou šířku a křičel by.
 */
export const BADGE_CSS = '.q-sbadges{display:flex;flex-wrap:wrap;align-items:center;gap:5px 8px;margin:6px 0 2px;line-height:1.3;font-weight:400;text-align:left;max-width:100%}.q-sbadge-g{display:inline-flex;flex-wrap:wrap;align-items:center;gap:2px 6px;max-width:100%}.q-sbadge{display:inline-block;box-sizing:border-box;max-width:100%;padding:3px 10px;border-radius:999px;background:var(--qb-bg);color:var(--qb-fg);font-size:12px;font-weight:700;letter-spacing:.01em;white-space:normal;overflow-wrap:anywhere;-webkit-font-smoothing:antialiased}.q-sbadge b{font-weight:800}.q-sbadge-g small{font-size:11.5px;font-weight:400;opacity:.75;color:inherit}@media (min-width:768px){.q-sbadges{margin-top:5px}.q-sbadge{font-size:12.5px}.q-sbadge-g small{font-size:12px}}';

/** Předvolby barev: pozadí a písmo. */
export const BADGE_LOOKS = {
  vanoce: { nazev: 'Vánoce', bg: '#b91c1c', fg: '#ffffff' },
  zelena: { nazev: 'Zelená', bg: '#dcfce7', fg: '#166534' },
  zlata: { nazev: 'Zlatá', bg: '#fef3c7', fg: '#92400e' },
  modra: { nazev: 'Modrá', bg: '#dbeafe', fg: '#1e40af' },
  cervena: { nazev: 'Červená', bg: '#fee2e2', fg: '#991b1b' },
  cerna: { nazev: 'Černá', bg: '#111111', fg: '#ffffff' }
} as const;
export type BadgeLook = keyof typeof BADGE_LOOKS | 'vlastni';

const HEX = /^#[0-9a-f]{6}$/i;
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rich = (t: string) => esc(t).split('**').map((one, i) => (i % 2 ? `<b>${one}</b>` : one)).join('');

/** Jeden odznak jako HTML — stejné třídy a styl jako na e-shopu. */
export function badgeHtml(b: { text: string; note: string; bg: string; fg: string }): string {
  if (!b.text.trim()) return '';
  const bg = HEX.test(b.bg) ? b.bg : BADGE_LOOKS.vanoce.bg;
  const fg = HEX.test(b.fg) ? b.fg : BADGE_LOOKS.vanoce.fg;
  return `<span class="q-sbadge-g"><span class="q-sbadge" style="--qb-bg:${bg};--qb-fg:${fg}">${rich(b.text.trim())}</span>`
    + `${b.note.trim() ? `<small>${rich(b.note.trim())}</small>` : ''}</span>`;
}
