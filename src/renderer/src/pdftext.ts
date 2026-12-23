/**
 * Text z PDF pro znalosti k článkům.
 *
 * pdf.js je jen v okně aplikace (v hlavním procesu žádná knihovna na PDF
 * není), takže soubor přečte okno a hotový text pošle k uložení. Stahuje
 * se až při prvním PDF — do běžného okna se knihovna nenačítá.
 *
 * Řádky se skládají podle polohy na stránce: velká mezera mezi řádky je
 * nový odstavec (podle odstavců se pak znalosti dělí na úryvky), běžný
 * konec řádku je mezera a rozdělené slovo se spojí.
 */
export async function pdfNaText(base64: string): Promise<string> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const bin = atob(base64);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const doc = await pdfjs.getDocument({ data }).promise;
  const stranky: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const obsah = await page.getTextContent();
    let out = '';
    let lastY: number | null = null;
    let lastH = 10;
    for (const it of obsah.items as any[]) {
      if (typeof it?.str !== 'string') continue;
      const y = Array.isArray(it.transform) ? it.transform[5] : null;
      const h = it.height || lastH;
      if (lastY !== null && y !== null && Math.abs(y - lastY) > 1) {
        const mezera = Math.abs(y - lastY) > Math.max(h, lastH) * 1.7;
        if (mezera) out = out.replace(/[ \t]+$/, '') + '\n\n';
        else if (/-$/.test(out) && !/\s-$/.test(out)) out = out.slice(0, -1);
        else if (!/\s$/.test(out)) out += ' ';
      }
      out += it.str;
      lastY = y;
      lastH = h;
    }
    stranky.push(out.trim());
  }
  await doc.destroy();
  return stranky.filter(Boolean).join('\n\n').replace(/[ \t]{2,}/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}
