/**
 * Plán odeslání vybraných objednávek — kdo je veze, jak se podají a co už
 * podané je.
 *
 * Patrik (26. 12.): „sjednotit ta tlačítka… aby se přes API odeslalo vždy vše
 * vybrané, nemusí být zvlášť tlačítko na jednotlivé dopravce… případně
 * dropdown, kde by se dalo zvolit po dopravcích… to samé se štítky".
 *
 * Balení má teď jedno „Odeslat" a jedny „Štítky". Rozhraní se před
 * kliknutím (i kvůli počtům na tlačítkách) ptá sem: objednávky se rozdělí
 * podle dopravce, u každého je způsob podání (API / naučený postup
 * v administraci / nejde) a co už je podané — to se znovu neposílá.
 */
import { telefon } from './tiskTelefon';
import { srovnejDoklady } from './telefonSdileni';
import type { DopravceId } from '../shared/tisk';
import type { OdeslaniPlan, OdeslaniDopravce } from '../shared/types';

const NAZEV: Record<DopravceId, string> = { zasilkovna: 'Zásilkovna', ppl: 'PPL', balikovna: 'Balíkovna' };

export async function plan(kody: string[]): Promise<OdeslaniPlan> {
  const stitky = await import('./stitky');
  const packeta = await import('./packeta');
  const pplapi = await import('./pplapi');
  const cpostapi = await import('./cpostapi');
  srovnejDoklady();

  const skupiny: Record<DopravceId, OdeslaniDopravce> = {} as any;
  const bezDopravce: string[] = [];
  for (const code of [...new Set(kody.filter(Boolean))]) {
    const d = await stitky.dopravceObjednavky(code);
    if (!d) { bezDopravce.push(code); continue; }
    if (!skupiny[d]) skupiny[d] = { id: d, nazev: NAZEV[d], zpusob: 'api', duvod: '', kody: [], kOdeslani: [], podane: [], seStitkem: [] };
    const g = skupiny[d];
    g.kody.push(code);
    if (stitky.stitekPro(code)) g.seStitkem.push(code);
    if (await stitky.jePodana(code, d)) g.podane.push(code); else g.kOdeslani.push(code);
  }

  for (const g of Object.values(skupiny)) {
    if (g.id === 'zasilkovna') {
      if (!packeta.packetaSetup().hasPassword) { g.zpusob = 'nelze'; g.duvod = 'chybí API heslo Zásilkovny (Nastavení → Doprava a doklady)'; }
      else g.duvod = 'přes API';
    } else if (g.id === 'ppl') {
      if (pplapi.pripraveno()) g.duvod = 'přes API';
      else if (telefon) { g.zpusob = 'nelze'; g.duvod = 'bez API jde PPL podat jen z Macu'; }
      else {
        g.zpusob = 'administrace';
        g.duvod = (await import('./postup')).stav('ppl').nauceno ? 'přes administraci na pozadí (naučený postup)' : 'poprvé se otevře administrace a postup se naučí';
      }
    } else if (g.id === 'balikovna') {
      if (cpostapi.pripraveno()) g.duvod = 'přes API České pošty';
      else if (telefon) { g.zpusob = 'nelze'; g.duvod = 'bez API jde Balíkovna podat jen z Macu'; }
      else {
        g.zpusob = 'administrace';
        g.duvod = (await import('./postup')).stav('cposta').nauceno ? 'přes Podání Online na pozadí (naučený postup)' : 'poprvé se otevře Podání Online a postup se naučí';
      }
    }
  }
  const poradi: DopravceId[] = ['zasilkovna', 'ppl', 'balikovna'];
  return { dopravci: poradi.map(id => skupiny[id]).filter(Boolean), bezDopravce };
}
