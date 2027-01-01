/**
 * Vykreslení štítků na telefonu.
 *
 * Mac má na to skryté okno, telefon to dělá přímo v rozhraní — jádro si
 * o to řekne přes `TiskTelefonu.swift` (`window.__tiskTelefon`). PDF se
 * čte verzí knihovny pro starší prohlížeče a bez samostatného vlákna:
 * stránka běží pod vlastním schématem, kde se vlákno spustit nemusí.
 */
import { nastavKnihovnu, rastr, rozdel } from './vykresleni';

let pripraveno: Promise<void> | null = null;
function priprav(): Promise<void> {
  return (pripraveno ??= (async () => {
    (globalThis as any).pdfjsWorker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs' as any);
    nastavKnihovnu(await import('pdfjs-dist/legacy/build/pdf.mjs' as any));
  })().catch(e => { pripraveno = null; throw e; }));
}

export function zapniTiskTelefonu(): void {
  (window as any).__tiskTelefon = async (fn: string, args: string): Promise<string> => {
    await priprav();
    const a = JSON.parse(args);
    if (fn === 'rastr') return JSON.stringify((await rastr(a[0], a[1])).map(s => ({ ...s, png: '' })));
    if (fn === 'rozdel') return JSON.stringify(await rozdel(a[0], a[1] ?? {}));
    throw new Error(`Tohle telefon vykreslit neumí (${fn}).`);
  };
}
