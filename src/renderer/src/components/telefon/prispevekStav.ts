import type { IgOverview, IgPost } from '@shared/types';

/** V jaké fázi příspěvek je — tatáž pravidla pro seznam, kalendář i detail. */
export type Faze = 'foto' | 'text' | 'schvalit' | 'vydat' | 'ceka';

export const FAZE: Record<Faze, { nazev: string; dalsi: string; ikona: string }> = {
  foto: { nazev: 'Chybí fotka', dalsi: 'Vyfotit', ikona: 'camera' },
  text: { nazev: 'Chybí text', dalsi: 'Napsat text', ikona: 'pen' },
  schvalit: { nazev: 'Ke schválení', dalsi: 'Přečíst a schválit', ikona: 'check' },
  vydat: { nazev: 'Schváleno', dalsi: 'Naplánovat', ikona: 'clock' },
  ceka: { nazev: 'Naplánováno', dalsi: '', ikona: 'clock' }
};

export const maMedia = (p: IgPost) =>
  p.media.length > 0 || !!p.mediaJinde || (p.videoLangs ?? []).length > 0;

/** Trhy, na které se dá vydat: zapnuté a s připojeným účtem; bez účtů všechny zapnuté. */
export function trhyPrispevku(o: IgOverview): { lang: string; label: string; color: string }[] {
  const zapnute = o.markets.filter(m => m.enabled);
  const sUctem = zapnute.filter(m => o.accounts.some(a => a.lang === m.lang));
  return sUctem.length ? sUctem : zapnute;
}

export function faze(p: IgPost, o: IgOverview): Faze {
  if (!maMedia(p)) return 'foto';
  const psane = p.captions.filter(c => c.text.trim()).map(c => c.lang);
  const chybi = p.captions.length
    ? p.captions.some(c => !c.text.trim())
    : trhyPrispevku(o).length > 0;
  if (!psane.length || chybi) return 'text';
  if (!p.approved) return 'schvalit';
  return p.vydat || p.captions.some(c => c.status === 'approved') ? 'ceka' : 'vydat';
}

export const nazevPrispevku = (p: IgPost) =>
  (p.planTitle || p.brief || p.planIdea || p.sourceCaption || 'Příspěvek').split('\n')[0].slice(0, 80);

const datum = (at: string) => new Date(at.replace(' ', 'T'));
export const jeTermin = (at: string) => !!at && Number.isFinite(datum(at).getTime());
export const minul = (at: string) => jeTermin(at) && datum(at).getTime() < Date.now();
/** Po třech dnech po termínu je nevyšlý příspěvek propadlý (stejně jako na Macu). */
export const propadl = (at: string) => jeTermin(at) && Date.now() - datum(at).getTime() > 3 * 86_400_000;

/** „dnes 18:00“, „zítra 18:00“, „čt 5. 1. 18:00“ */
export function kdy(at: string): string {
  if (!jeTermin(at)) return 'bez termínu';
  const d = datum(at);
  const pulnoc = new Date(); pulnoc.setHours(0, 0, 0, 0);
  const dny = Math.floor((d.getTime() - pulnoc.getTime()) / 86_400_000);
  const cas = d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  if (dny === 0) return `dnes ${cas}`;
  if (dny === 1) return `zítra ${cas}`;
  return `${d.toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' })} ${cas}`;
}

/** Jeden příspěvek, dva příspěvky, pět příspěvků */
export const kusy = (n: number) => `${n} ${n === 1 ? 'příspěvek' : n >= 2 && n <= 4 ? 'příspěvky' : 'příspěvků'}`;
