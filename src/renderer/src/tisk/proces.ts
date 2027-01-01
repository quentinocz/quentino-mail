/**
 * Tiskový proces — skryté okno aplikace (adresa `#tisk`).
 *
 * Dělá to, co hlavní proces sám neumí:
 *  - vykreslí PDF se štítky od dopravce do obrazu (pdf.js) a rozdělí arch
 *    A4 na jednotlivé štítky,
 *  - mluví s tiskárnou přes Bluetooth (Web Bluetooth) nebo přes sériový
 *    port (Bluetooth SPP, Web Serial).
 *
 * Okno je schované: tisk jde na pozadí, bez vyskočeného dialogu. Hlavní
 * proces volá funkce na `window.__tisk` přes `executeJavaScript` — s
 * příznakem uživatelského gesta, bez kterého by prohlížeč Bluetooth ani
 * sériový port neotevřel.
 */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { BLE_SLUZBY, kousky, zBase64 } from '@shared/tisk';
import { nastavKnihovnu, rastr, rozdel } from './vykresleni';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

nastavKnihovnu(pdfjs);

const pauza = (ms: number) => new Promise(r => setTimeout(r, ms));

/* ---------- Bluetooth (BLE) ---------- */

let ble: { device: any; znak: any } | null = null;

async function zapisovatelny(server: any): Promise<{ znak: any; sluzba: string }> {
  for (const uuid of BLE_SLUZBY) {
    let sluzba: any;
    try { sluzba = await server.getPrimaryService(uuid); } catch { continue; }
    const znaky = await sluzba.getCharacteristics();
    const z = znaky.find((c: any) => c.properties.writeWithoutResponse) ?? znaky.find((c: any) => c.properties.write);
    if (z) return { znak: z, sluzba: uuid };
  }
  throw new Error('Tiskárna nemá žádnou známou službu pro data. Zkus připojení přes sériový port.');
}

/** Hledání: prohlížeč nabídne zařízení, hlavní proces vybere (nebo je ukáže v nastavení) */
async function bleHledej(): Promise<{ id: string; nazev: string; sluzba: string }> {
  const nav: any = navigator;
  if (!nav.bluetooth) throw new Error('Bluetooth v tomhle počítači není k dispozici.');
  const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BLE_SLUZBY });
  const server = await device.gatt.connect();
  const { znak, sluzba } = await zapisovatelny(server);
  ble = { device, znak };
  device.addEventListener('gattserverdisconnected', () => { ble = null; });
  return { id: device.id, nazev: device.name ?? '', sluzba };
}

async function bleTiskni(uloh: string[]): Promise<number> {
  if (!ble || !ble.device.gatt.connected) {
    ble = null;
    /* Hlavní proces vybere zapamatovanou tiskárnu sám, bez okna */
    await bleHledej();
  }
  const { znak } = ble!;
  let velikost = 180;
  let poslano = 0;
  for (const u of uloh) {
    const data = zBase64(u);
    for (let i = 0; i < data.length;) {
      const kus = data.subarray(i, Math.min(data.length, i + velikost));
      try {
        if (znak.properties.writeWithoutResponse) await znak.writeValueWithoutResponse(kus);
        else await znak.writeValue(kus);
      } catch (e) {
        /* Malé MTU: zkusit menší kousky, jinak vzdát */
        if (velikost > 20) { velikost = 20; continue; }
        throw e;
      }
      i += kus.length;
      poslano += kus.length;
      /* Tiskárna má malou vyrovnávací paměť — bez pauz by data ztrácela */
      if (znak.properties.writeWithoutResponse && (poslano / velikost) % 20 === 0) await pauza(15);
    }
    await pauza(300);
  }
  return poslano;
}

/* ---------- Sériový port (Bluetooth SPP) ---------- */

async function serialTiskni(uloh: string[], baud: number): Promise<number> {
  const nav: any = navigator;
  if (!nav.serial) throw new Error('Sériové porty v tomhle počítači nejdou otevřít.');
  const port = await nav.serial.requestPort();
  await port.open({ baudRate: baud || 9600 });
  let poslano = 0;
  try {
    const w = port.writable.getWriter();
    for (const u of uloh) {
      for (const kus of kousky(zBase64(u), 4096)) { await w.write(kus); poslano += kus.length; }
      await pauza(300);
    }
    w.releaseLock();
  } finally {
    await port.close().catch(() => {});
  }
  return poslano;
}

export function spustTiskovyProces(): void {
  document.title = 'Tisk štítků';
  (window as any).__tisk = { rastr, rozdel, bleHledej, bleTiskni, serialTiskni, pripraveno: true };
}
