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
import { BLE_SLUZBY, doBase64, kousky, naBity, stitkyNaStrance, zabal, zBase64 } from '@shared/tisk';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

interface Stitek { png: string; bajty: string; w: number; h: number }

const pauza = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Šedotón z RGBA plátna */
function sede(ctx: CanvasRenderingContext2D, w: number, h: number): Uint8Array {
  const d = ctx.getImageData(0, 0, w, h).data;
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) {
    const a = d[i * 4 + 3] / 255;
    /* Průhledné je bílé (štítek je papír) */
    out[i] = Math.round(255 - a * (255 - (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114)));
  }
  return out;
}

/**
 * PDF → štítky v rozměru tiskárny.
 *
 * Každá stránka se vykreslí v rozlišení tiskárny, najdou se na ní štítky
 * (celá stránka, nebo čtvrtiny archu A4), štítek na šířku se otočí a
 * vměstná do rozměru 4×6 se zachovaným poměrem stran.
 */
async function rastr(pdfB64: string, o: { w: number; h: number; dpi: number }): Promise<Stitek[]> {
  const doc = await pdfjs.getDocument({ data: zBase64(pdfB64) }).promise;
  const out: Stitek[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: o.dpi / 72 });
    const plat = document.createElement('canvas');
    plat.width = Math.ceil(vp.width);
    plat.height = Math.ceil(vp.height);
    const ctx = plat.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, plat.width, plat.height);
    await page.render({ canvas: plat, canvasContext: ctx, viewport: vp } as any).promise;
    const bity = naBity(sede(ctx, plat.width, plat.height));
    for (const c of stitkyNaStrance(plat.width, plat.height, bity, o.dpi)) {
      const stitek = document.createElement('canvas');
      stitek.width = o.w;
      stitek.height = o.h;
      const s = stitek.getContext('2d', { willReadFrequently: true })!;
      s.fillStyle = '#fff';
      s.fillRect(0, 0, o.w, o.h);
      s.imageSmoothingEnabled = true;
      s.imageSmoothingQuality = 'high';
      /* Štítek na šířku na roli na výšku: otočit o 90° */
      const otocit = (c.w > c.h) !== (o.w > o.h);
      const cw = otocit ? c.h : c.w;
      const ch = otocit ? c.w : c.h;
      const k = Math.min(o.w / cw, o.h / ch);
      const dw = cw * k; const dh = ch * k;
      s.save();
      s.translate(o.w / 2, o.h / 2);
      if (otocit) s.rotate(Math.PI / 2);
      const ow = otocit ? dh : dw; const oh = otocit ? dw : dh;
      s.drawImage(plat, c.x, c.y, c.w, c.h, -ow / 2, -oh / 2, ow, oh);
      s.restore();
      const b = naBity(sede(s, o.w, o.h));
      /* Čistě černobílý náhled — přesně to, co vyjde z tiskárny */
      const img = s.getImageData(0, 0, o.w, o.h);
      for (let i = 0; i < b.length; i++) {
        const v = b[i] ? 0 : 255;
        img.data[i * 4] = v; img.data[i * 4 + 1] = v; img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255;
      }
      s.putImageData(img, 0, 0);
      out.push({ png: stitek.toDataURL('image/png'), bajty: doBase64(zabal(b, o.w, o.h)), w: o.w, h: o.h });
    }
  }
  await doc.destroy();
  return out;
}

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
  (window as any).__tisk = { rastr, bleHledej, bleTiskni, serialTiskni, pripraveno: true };
}
