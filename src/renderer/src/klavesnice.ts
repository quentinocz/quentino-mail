/**
 * Klávesnice na telefonu.
 *
 * iOS při psaní stránku nezmenší, ale **posune** — hlavička uteče nahoru,
 * lišta doprostřed a po zavření klávesnice se to vrátí jen někdy. Proto:
 *  - nativní obal posun zakáže a pošle výšku klávesnice (`Klavesnice.swift`),
 *  - tady se z ní udělá `--kb` a rozvržení se zkrátí samo (`telefon.css`),
 *  - a nakonec se dorovná, aby bylo vidět to, do čeho se píše.
 *
 * V prohlížeči (náhledy) se výška bere z `visualViewport`.
 */
import { api } from './api';

const koren = document.documentElement;
let vyska = 0;
let nativni = false;

function posuvnik(el: Element | null): HTMLElement | null {
  for (let n = el?.parentElement ?? null; n && n !== document.body; n = n.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return null;
}

/** Kde se právě píše: u editoru místo kurzoru, jinak celé pole */
function mistoPsani(el: HTMLElement): DOMRect {
  if (el.isContentEditable) {
    const vyber = window.getSelection();
    if (vyber?.rangeCount) {
      const r = vyber.getRangeAt(0).getBoundingClientRect();
      if (r.height) return r;
    }
    const r = el.getBoundingClientRect();
    return new DOMRect(r.x, r.y, r.width, Math.min(r.height, 40));
  }
  return el.getBoundingClientRect();
}

function dorovnej(): void {
  // Kdyby stránku posunul systém, vrátí se na místo
  if (window.scrollY || window.scrollX) window.scrollTo(0, 0);
  const el = document.activeElement as HTMLElement | null;
  if (!vyska || !el || !(el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
  const s = posuvnik(el);
  if (!s) return;
  const ram = s.getBoundingClientRect();
  const r = mistoPsani(el);
  const okraj = 14;
  // Přilepená hlavička a náhled videa pole zakryjí stejně jako okraj okna
  const shora = Math.max(ram.top, ...[...s.querySelectorAll('.pd-hlava, .vt-nahled')].map(x => x.getBoundingClientRect().bottom));
  if (r.bottom > ram.bottom - okraj) s.scrollTop += r.bottom - ram.bottom + okraj;
  else if (r.top < shora + okraj) s.scrollTop -= shora + okraj - r.top;
}

export function nastavKlavesnici(px: number): void {
  const nova = px > 60 ? Math.round(px) : 0;
  if (nova !== vyska) {
    vyska = nova;
    koren.style.setProperty('--kb', `${nova}px`);
    if (nova) koren.dataset.kb = 'on'; else delete koren.dataset.kb;
  }
  requestAnimationFrame(dorovnej);
}

export function hlidejKlavesnici(): void {
  api.on('telefon:klavesnice', (p: any) => { nativni = true; nastavKlavesnici(Number(p?.vyska) || 0); });
  const vv = window.visualViewport;
  const zmereno = () => {
    if (nativni || !vv || koren.dataset.formFactor !== 'phone') return;
    nastavKlavesnici(window.innerHeight - vv.height);
  };
  vv?.addEventListener('resize', zmereno);
  // Přechod mezi poli při otevřené klávesnici výšku nemění, ale nové pole může být schované
  document.addEventListener('focusin', () => { if (vyska) setTimeout(dorovnej, 60); });
}
