/**
 * Stav objednávek v Balení — čtyři ikonky u každé objednávky.
 *
 * Patrik (26. 12.): „v seznamu objednávek v pravém sloupci u každé
 * objednávky ikonky, které budou znázorňovat, zda byla/nebyla již podána
 * k dopravci, nestažena/stažena/vytištěna faktura, nevytištěn/vytištěn
 * štítek, v e-shopu je/není sledovací číslo k zásilce".
 *
 * Všechno se skládá z toho, co aplikace už ví (žádný dotaz ven): záznamy
 * o podání a zásilkách z API, uložené štítky a zásobník, mezisklad a
 * záznamy faktur, sledovací čísla a feed e-shopu.
 */
import { getDb } from './db';
import type { BaleniStav } from '../shared/types';

const OSOBNI = /osobn[íi]\s*odb[eě]r|vyzvednut[íi]\s*(na|v)\s*(prodejn|kancel|sklad)|na\s*prodejn/i;

export async function stavy(codes: string[]): Promise<Record<string, BaleniStav>> {
  const kody = [...new Set((codes ?? []).map(String).filter(Boolean))].slice(0, 800);
  const out: Record<string, BaleniStav> = {};
  if (!kody.length) return out;

  const [stitky, invoices, packeta, pplapi, cpostapi, sledovani, dopravci] = await Promise.all([
    import('./stitky'), import('./invoices'), import('./packeta'), import('./pplapi'),
    import('./cpostapi'), import('./sledovani'), import('./dopravci')
  ]);

  /* Objednávky z feedu: doprava a sledovací číslo v e-shopu */
  const shop = new Map<string, { shipment: string; tracking: string }>();
  for (let i = 0; i < kody.length; i += 400) {
    const kus = kody.slice(i, i + 400);
    try {
      for (const r of getDb().prepare(`SELECT code, shipment, tracking FROM shop_orders WHERE code IN (${kus.map(() => '?').join(',')})`).all(...kus) as any[]) {
        const s = shop.get(String(r.code));
        /* Objednávka může být ve feedu víckrát (trhy) — číslo z kteréhokoli */
        if (!s || (!s.tracking && r.tracking)) shop.set(String(r.code), { shipment: String(r.shipment ?? ''), tracking: String(r.tracking ?? '').trim() });
      }
    } catch { /* bez feedu */ }
  }

  const stitek = stitky.stitkyPro(kody);
  const zasobnik = new Set(stitky.zasobnik().map(z => z.code));
  const podani = stitky.podaniPro(kody);
  const packety = new Map(packeta.packetsFor(kody).filter(p => p.packetId).map(p => [p.code, p]));
  const ppl = new Map(pplapi.zasilkyPro(kody).map(z => [z.code, z]));
  const cp = new Map(cpostapi.zasilkyPro(kody).map(z => [z.code, z]));
  const faktury = invoices.stavFaktur(kody);
  /* Sledovací čísla: nejnovější u objednávky (seznam je od nejnovějších) */
  const sled = new Map<string, ReturnType<typeof sledovani.seznam>[number]>();
  for (let i = 0; i < kody.length; i += 400) {
    for (const z of sledovani.seznam({ kody: kody.slice(i, i + 400) })) if (!sled.has(z.code)) sled.set(z.code, z);
  }

  for (const code of kody) {
    const o = shop.get(code);
    const rozpoznano = o ? dopravci.rozpoznej(o.shipment) : null;
    const dopravce = rozpoznano?.dopravce ?? stitek[code]?.dopravce ?? null;
    const bezDopravce: BaleniStav['bezDopravce'] = dopravce ? ''
      : rozpoznano?.prirazeni?.dopravce === 'jiny' || OSOBNI.test(o?.shipment ?? '') ? 'nepodava' : 'nevi';

    /* Podání: kdokoli z toho, co o zásilce víme */
    const pod = podani[code];
    const pk = packety.get(code);
    const pp = ppl.get(code);
    const cz = cp.get(code);
    const st = stitek[code];
    const z = sled.get(code);
    let podano = true;
    let podanoKdy = '';
    let podanoJak = '';
    if (pk) { podanoKdy = pk.at; podanoJak = 'přes API Zásilkovny'; }
    else if (pp) { podanoKdy = pp.at; podanoJak = 'přes API PPL'; }
    else if (cz) { podanoKdy = cz.at; podanoJak = 'přes API České pošty'; }
    else if (pod) { podanoKdy = pod.kdy; podanoJak = pod.zpusob === 'portál' ? 'v administraci dopravce' : 'už podaná (štítek stažený z administrace)'; }
    else if (st) { podanoKdy = st.kdy; podanoJak = 'má štítek od dopravce'; }
    else if (o?.tracking) { podanoJak = 'mimo aplikaci (číslo je v e-shopu)'; }
    else podano = false;

    const cislo = z?.cislo || st?.cislo || pk?.barcode || pp?.shipmentNumber || cz?.cislo || o?.tracking || '';
    const vEshopuJak = z?.upgatesZpusob || (o?.tracking ? 'eshop' : '');
    const f = faktury[code] ?? { cislo: '', stav: 'zadna' as const, kdy: '', kde: '' };

    out[code] = {
      code, dopravce, bezDopravce,
      podano, podanoKdy, podanoJak,
      faktura: f.stav, fakturaCislo: f.cislo, fakturaKdy: f.kdy, fakturaKde: f.kde,
      stitek: !st ? 'zadny' : zasobnik.has(code) ? 'zasobnik' : st.vytisknuto ? 'vytisteny' : 'stazeny',
      stitekKdy: st ? (st.vytisknuto || st.kdy) : '',
      cislo,
      vEshopu: !!vEshopuJak,
      vEshopuJak,
      vEshopuKdy: z?.upgatesKdy ?? '',
      sledovani: z ? {
        cislo: z.cislo, dopravce: z.dopravce, faze: z.faze, stav: z.stav, stavKdy: z.stavKdy,
        kontrolaKdy: z.kontrolaKdy, dorucenoKdy: z.dorucenoKdy, chyba: z.chyba, url: z.url
      } : null
    };
  }
  return out;
}
