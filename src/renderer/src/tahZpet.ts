/**
 * Tah od levého okraje zavře nejvyšší okno — na telefonu, všude stejně.
 *
 * Okna a panely mají zavírání každé svoje; tady se jen najde to navrchu
 * a zmáčkne se jeho tlačítko (krok zpět má přednost před zavřením). Kde
 * okno žádné není, platí gesta obrazovek (`useEdgeBack`).
 */
const OKNA = '.overlay, .sheet-scrim';

function nejvyssi(): HTMLElement | null {
  const vse = [...document.querySelectorAll<HTMLElement>(OKNA)].filter(o => o.offsetWidth > 0);
  return vse.find(o => !vse.some(x => x !== o && (o.contains(x)
    || (!x.contains(o) && !!(o.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING))))) ?? null;
}

function tlacitkoZpet(okno: HTMLElement): HTMLElement | null {
  const videt = (v: string) => [...okno.querySelectorAll<HTMLElement>(v)].find(b => b.offsetWidth > 0) ?? null;
  return videt('.m-krok-zpet, .m-back')
    ?? videt('.modal-head [aria-label="Zavřít"], .modal-head [data-tip^="Zavřít"], .sheet-head [aria-label="Zavřít"]')
    ?? videt('.modal-head .icon-btn:last-child, .sheet-head .icon-btn:last-child, .sheet-head button:last-child');
}

export function hlidejTahZpet(): void {
  let x = 0; let y = 0; let ma = false; let okno: HTMLElement | null = null;
  const zastav = (e: Event) => { if (ma) e.stopImmediatePropagation(); };
  window.addEventListener('touchstart', e => {
    const t = e.touches[0];
    okno = t.clientX <= 24 && e.touches.length === 1 ? nejvyssi() : null;
    ma = !!okno; x = t.clientX; y = t.clientY;
    zastav(e);
  }, { passive: true, capture: true });
  window.addEventListener('touchmove', e => {
    if (!ma) return;
    zastav(e);
    const t = e.touches[0];
    if (Math.abs(t.clientY - y) > 50) { ma = false; return; }
    if (t.clientX - x < 70) return;
    ma = false;
    if (okno) tlacitkoZpet(okno)?.click();
  }, { passive: true, capture: true });
  window.addEventListener('touchend', () => { ma = false; }, { capture: true });
}
