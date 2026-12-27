import QRCode from 'qrcode';
import type { Merka, Prvek, Rozvrzeni, StitekFormat } from '@shared/stitkyProduktu';
import { peceId } from '@shared/stitkyProduktu';

/**
 * Kreslení štítku na plátno — stejná funkce pro náhled v okně i pro tisk
 * (jen jiné rozlišení). Rozměry jsou v mm, na plátno se převádí
 * `pxNaMm`. Písmo je systémové bezpatkové (Helvetica): je na každém Macu,
 * plátno i měření ho vidí stejně a v malých velikostech je z termotiskárny
 * čitelné.
 */
export const PISMO = '"Helvetica Neue", Helvetica, Arial, sans-serif';
export const PISMO_MONO = 'Menlo, "SF Mono", Monaco, monospace';

/** Pro tisk: 12 bodů na mm ≈ 305 dpi (termotiskárna má 203, A4 300+) */
export const TISK_PX_NA_MM = 12;

let merici: CanvasRenderingContext2D | null = null;
/** Šířka textu v mm podle skutečného písma */
export const merkaPlatno: Merka = (text, vel, vaha, mono) => {
  if (!merici) merici = document.createElement('canvas').getContext('2d');
  if (!merici) return text.length * vel * 0.55;
  merici.font = `${vaha} ${vel * 100}px ${mono ? PISMO_MONO : PISMO}`;
  return merici.measureText(text).width / 100;
};

/** Mřížka QR kódu (modules) — počítá se jednou pro text */
const qrCache = new Map<string, { vel: number; data: Uint8Array | boolean[] }>();
export function qrMrizka(text: string): { vel: number; data: Uint8Array | boolean[] } | null {
  if (!text) return null;
  let m = qrCache.get(text);
  if (!m) {
    try {
      const q = QRCode.create(text, { errorCorrectionLevel: text.length > 60 ? 'L' : 'M' });
      m = { vel: q.modules.size, data: q.modules.data as any };
      qrCache.set(text, m);
    } catch { return null; }
  }
  return m;
}

export interface Zdroje {
  logo?: HTMLImageElement | null;
  qrText?: string;
}

/** Obrázek loga z data URL (do plátna se kreslí až načtený) */
export function nactiObrazek(src: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Nakreslí štítek. `termo` = černobíle (termotiskárna tiskne jen černou —
 * logo se převede na šedou, ať z něj po prahování nezbude černý obdélník).
 */
export function kresliStitek(ctx: CanvasRenderingContext2D, f: Pick<StitekFormat, 'sirka' | 'vyska' | 'tvar' | 'druh'>, roz: Rozvrzeni,
  px: number, z: Zdroje, moznosti: { nahled?: boolean } = {}): void {
  const W = f.sirka * px;
  const H = f.vyska * px;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (f.tvar === 'kruh') {
    ctx.beginPath();
    ctx.arc(W / 2, H / 2, Math.min(W, H) / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    if (moznosti.nahled) ctx.clip();
  } else {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
  }
  const cerna = '#111';
  const seda = f.druh === 'termo' ? '#111' : '#4a4a4a';
  for (const p of roz.prvky) kresliPrvek(ctx, p, px, z, cerna, seda, f.druh === 'termo');
  ctx.restore();
}

function kresliPrvek(ctx: CanvasRenderingContext2D, p: Prvek, px: number, z: Zdroje, cerna: string, seda: string, termo: boolean) {
  switch (p.typ) {
    case 'text': {
      ctx.fillStyle = p.barva === 'seda' ? seda : cerna;
      ctx.font = `${p.vaha} ${p.vel * px}px ${p.pismo === 'mono' ? PISMO_MONO : PISMO}`;
      ctx.textAlign = p.zarovnani === 'middle' ? 'center' : p.zarovnani === 'end' ? 'right' : 'left';
      ctx.textBaseline = 'alphabetic';
      if (p.prolozeni) (ctx as any).letterSpacing = `${p.prolozeni * p.vel * px}px`;
      ctx.fillText(p.text, p.x * px, p.y * px);
      if (p.prolozeni) (ctx as any).letterSpacing = '0px';
      return;
    }
    case 'logo': {
      if (!z.logo) return;
      ctx.save();
      if (termo) ctx.filter = 'grayscale(1) contrast(1.6)';
      ctx.drawImage(z.logo, p.x * px, p.y * px, p.w * px, p.h * px);
      ctx.restore();
      return;
    }
    case 'qr': {
      const m = z.qrText ? qrMrizka(z.qrText) : null;
      if (!m) return;
      /* Celé body: moduly zarovnané na pixely, ať je QR ostrý i z termotiskárny */
      const modul = Math.max(1, Math.floor((p.vel * px) / m.vel));
      const vel = modul * m.vel;
      const x0 = Math.round(p.x * px + (p.vel * px - vel) / 2);
      const y0 = Math.round(p.y * px + (p.vel * px - vel) / 2);
      ctx.fillStyle = cerna;
      for (let r = 0; r < m.vel; r++) {
        for (let s = 0; s < m.vel; s++) {
          if (m.data[r * m.vel + s]) ctx.fillRect(x0 + s * modul, y0 + r * modul, modul, modul);
        }
      }
      return;
    }
    case 'pece': {
      const sym = peceId(p.id);
      if (!sym) return;
      const k = (p.vel * px) / 24;
      ctx.save();
      ctx.translate(p.x * px, p.y * px);
      ctx.scale(k, k);
      ctx.strokeStyle = cerna;
      ctx.fillStyle = cerna;
      ctx.lineWidth = 1.7;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      for (const d of sym.d) ctx.stroke(new Path2D(d));
      for (const d of sym.plne ?? []) ctx.fill(new Path2D(d));
      if (sym.text) {
        ctx.font = `700 ${sym.text.vel}px ${PISMO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(sym.text.t, sym.text.x, sym.text.y);
      }
      ctx.restore();
      return;
    }
    case 'cara': {
      ctx.strokeStyle = seda;
      ctx.lineWidth = Math.max(1, 0.2 * px);
      ctx.beginPath();
      ctx.moveTo(p.x1 * px, p.y1 * px);
      ctx.lineTo(p.x2 * px, p.y2 * px);
      ctx.stroke();
    }
  }
}

/** Štítek jako PNG (data URL) pro tisk */
export function pngStitku(f: Pick<StitekFormat, 'sirka' | 'vyska' | 'tvar' | 'druh'>, roz: Rozvrzeni, z: Zdroje, px = TISK_PX_NA_MM): string {
  const c = document.createElement('canvas');
  c.width = Math.round(f.sirka * px);
  c.height = Math.round(f.vyska * px);
  const ctx = c.getContext('2d')!;
  kresliStitek(ctx, f, roz, px, z);
  return c.toDataURL('image/png');
}
