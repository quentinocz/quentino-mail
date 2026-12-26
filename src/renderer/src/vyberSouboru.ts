import { api } from './api';

/**
 * Výběr souborů z počítače — jedna cesta pro celou aplikaci.
 *
 * Patrik (25. 12.): „rozbité tlačítko na nahrání z PC" u bannerů — stejně
 * jako dřív u článků. `<input type="file">` otevře na Macu výběr přivěšený
 * k oknu a začne ve složce, kde se vybíralo naposledy; když to byla sdílená
 * složka v iCloudu, výběr se zasekl (beachball) a nevrátil nic. Na počítači
 * se proto vybírá systémovým dialogem z hlavního procesu (`soubory:vyber`),
 * který začíná v bezpečné složce. V telefonu (a kdyby hlavní proces
 * neodpověděl) zůstává výběr v okně.
 */
export async function vyberSoubory(volby: { accept?: string; multiple?: boolean; nazev?: string } = {}): Promise<File[]> {
  /*
   * Telefon (a prohlížeč bez Electronu) rovnou v okně — a hned, ještě
   * v kliknutí: po čekání na odpověď by iOS výběr bez dotyku nepustil.
   */
  if (!naPocitaci()) return vyberVOkne(volby);
  /*
   * Na počítači jen přes hlavní proces (na Macu samostatný proces s výběrem,
   * dialogy.ts). Výběr v okně (`<input type="file">`) tu záměrně není ani
   * jako pojistka: otevírá tentýž systémový panel uvnitř aplikace, který se
   * zasekával — pojistka by jen zopakovala tu samou chybu.
   */
  const vybrane = await api.media.vyber(volby);
  return vybrane.map(one => new File([one.data as BlobPart], one.name, { type: one.type }));
}

/** Desktop: preload Electronu dává `pathFor`, obal aplikace v telefonu ne */
function naPocitaci(): boolean {
  return typeof (window as any).api?.pathFor === 'function';
}

/** Jeden soubor, nebo `null`, když se výběr zrušil */
export async function vyberSoubor(accept?: string, nazev?: string): Promise<File | null> {
  return (await vyberSoubory({ accept, nazev }))[0] ?? null;
}

/** Výběr přes prohlížeč (`<input type="file">`) — telefon a pojistka */
export function vyberVOkne(volby: { accept?: string; multiple?: boolean } = {}): Promise<File[]> {
  return new Promise(resolve => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = !!volby.multiple;
    if (volby.accept) input.accept = volby.accept;
    input.style.display = 'none';
    let hotovo = false;
    const konec = (files: File[]) => {
      if (hotovo) return;
      hotovo = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => konec([...(input.files ?? [])]));
    input.addEventListener('cancel', () => konec([]));
    document.body.appendChild(input);
    input.click();
  });
}
