/**
 * Hlídání projektu Supabase — upozornění, když leží, a když se vzpamatuje.
 *
 * Patrik (24. 12.): projekt hlásil „Database Unhealthy" a dozvěděl se to
 * až z chybové hlášky u textů na webu. Teď: když projekt odpovídá chybou
 * výpadku (522, 544, 503…) déle než pět minut, přijde upozornění na
 * telefon s odkazem rovnou na restart projektu — a druhé, až zase běží.
 * V aplikaci se totéž ukáže hláškou.
 *
 * Každý spuštěný Mac hlásí sám za sebe, jednou za výpadek.
 */
import { BrowserWindow } from 'electron';
import { vypadkyHostu, stavJistice, supabaseFetch } from './uloziste';
import { notifyPhone, wantsNotify } from './notify';

/** Po kolika minutách výpadku se ozvat */
export const UPOZORNIT_PO_MS = 5 * 60_000;

/** Výpadky, o kterých už šla zpráva (host → začátek výpadku) */
const ohlasene = new Map<string, number>();

export interface VypadekSupabase { host: string; od: string; minut: number; ohlaseno: boolean; restart: string }

/** Odkaz na restart projektu v administraci Supabase */
export function odkazRestart(host: string): string {
  const ref = /^([a-z0-9]{15,30})\.supabase\.(co|in)$/i.exec(host)?.[1];
  return ref ? `https://supabase.com/dashboard/project/${ref}/settings/general` : 'https://supabase.com/dashboard/projects';
}

export function vypadky(): VypadekSupabase[] {
  return vypadkyHostu().map(v => ({
    host: v.host, od: new Date(v.od).toISOString(), minut: Math.floor((Date.now() - v.od) / 60_000),
    ohlaseno: ohlasene.get(v.host) === v.od, restart: odkazRestart(v.host)
  }));
}

function oznam(data: unknown) {
  try { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('supabase:vypadek', data); } catch { /* bez oken */ }
}

const cas = (ms: number) => new Date(ms).toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });

/**
 * Oťukání, které opravdu sáhne do databáze projektu: jeden řádek chatu
 * (REST), nebo seznam kbelíků úložiště. Brána projektu bez klíče odpoví
 * i s ležící databází, takže holé „je tam někdo?" by hlásilo planý návrat.
 */
async function sondaDb(host: string): Promise<void> {
  const { projects } = await import('./keepalive');
  const { webStorage } = await import('./webtexts');
  const p = projects().find(x => x.host === host);
  const w = webStorage();
  const cil = p ? { url: `${p.url}${p.probe}`, key: p.key }
    : (w.url && w.key && w.url.includes(host)) ? { url: `${w.url.replace(/\/+$/, '')}/storage/v1/bucket`, key: w.key } : null;
  if (!cil) return;
  await supabaseFetch(cil.url, { headers: { apikey: cil.key, Authorization: `Bearer ${cil.key}` } }).catch(() => null);
}

/**
 * Jedno kolo kontroly. Během výpadku se projekt jednou za kolo oťukne
 * (když ho jistič zrovna nedrží) — jinak by se o návratu nevědělo, dokud
 * se na něj neobrátí něco jiného.
 */
export async function kontrola(
  sonda: (host: string) => Promise<void> = sondaDb,
  posli: typeof notifyPhone = notifyPhone
): Promise<void> {
  const ted = Date.now();
  for (const v of vypadkyHostu()) {
    if (stavJistice(v.host).pauzaDo <= ted) await sonda(v.host);
  }
  const aktualni = vypadkyHostu();
  for (const v of aktualni) {
    if (ted - v.od < UPOZORNIT_PO_MS || ohlasene.get(v.host) === v.od) continue;
    ohlasene.set(v.host, v.od);
    const minut = Math.floor((ted - v.od) / 60_000);
    oznam({ host: v.host, ok: false, minut, restart: odkazRestart(v.host) });
    if (wantsNotify('system')) {
      await posli('system', 'Supabase neodpovídá',
        `Projekt ${v.host.split('.')[0]} hlásí chybu databáze od ${cas(v.od)} (${minut} min). Texty, kabina, chat a synchronizace teď nejdou. `
        + 'Klepni a projekt restartuj: Settings → General → Restart project.',
        { click: odkazRestart(v.host), priority: 4 });
    }
  }
  for (const [host, od] of [...ohlasene.entries()]) {
    if (aktualni.some(v => v.host === host)) continue;
    ohlasene.delete(host);
    oznam({ host, ok: true });
    if (wantsNotify('system')) {
      await posli('system', 'Supabase zase běží', `Projekt ${host.split('.')[0]} se po výpadku od ${cas(od)} zase ozývá. Aplikace dožene, co nestihla.`, { priority: 2 });
    }
  }
}

export function hlidej(): void {
  setInterval(() => { void kontrola().catch(() => {}); }, 60_000);
}

export const __test = { ohlasene };
