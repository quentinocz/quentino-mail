/**
 * Kousek Electronu, který potřebuje společný kód: cesty, události do
 * rozhraní a okno administrace. Okno je na telefonu skrytý prohlížeč
 * (`Okna` v Jadro.swift); `show` ho ukáže přes celou obrazovku.
 */
import { h, cekej } from '../most';
const z = () => JSON.parse(h.zarizeni());
export const app = {
  getPath: (co: string) => (co === 'temp' ? z().docasne : z().data),
  getVersion: () => String(z().verze ?? ''),
  getName: () => 'Quentino App'
};
export const shell = { openExternal: (url: string) => cekej('otevri', url) };
export const safeStorage = { isEncryptionAvailable: () => true };
export const session = {} as any;
export const dialog = {};
export const net = { fetch: (url: string, o?: any) => fetch(url, o) };
export const nativeImage = {};
export const Notification = class { static isSupported() { return false; } show() {} on() {} };

const rozhrani = {
  isDestroyed: () => false,
  webContents: { send: (kanal: string, data: any) => h.udalost(kanal, JSON.stringify(data ?? {})), isDestroyed: () => false }
};

let citac = 0;
const okna = new Map<number, BrowserWindow>();
type Fn = (...a: any[]) => void;
class Posluchaci {
  private p = new Map<string, Fn[]>();
  on(u: string, f: Fn) { this.p.set(u, [...(this.p.get(u) ?? []), f]); return this; }
  once(u: string, f: Fn) { const j: Fn = (...a) => { this.off(u, j); f(...a); }; return this.on(u, j); }
  off(u: string, f: Fn) { this.p.set(u, (this.p.get(u) ?? []).filter(x => x !== f)); return this; }
  removeListener(u: string, f: Fn) { return this.off(u, f); }
  zavolej(u: string, ...a: any[]) { for (const f of this.p.get(u) ?? []) { try { f(...a); } catch (e) { console.error('okno', u, e as any); } } }
}

export class BrowserWindow extends Posluchaci {
  static getAllWindows(): any[] { return [rozhrani]; }
  static getFocusedWindow() { return null; }
  static fromWebContents() { return null; }
  private id = ++citac; private pryc = false; private videt = false; private nacita = false; private url = '';
  private pripraveno: Promise<any>;
  webContents: any;
  constructor(o: any = {}) {
    super();
    okna.set(this.id, this);
    this.pripraveno = cekej('okno', this.id, 'zaloz', { titulek: o.title ?? '', sirka: o.width ?? 1200, vyska: o.height ?? 900 });
    this.videt = o.show === true;
    const w = new Posluchaci() as any;
    const skript = async (kod: string) => { await this.pripraveno; if (this.pryc) return null; return cekej('okno', this.id, 'skript', { kod }); };
    w.executeJavaScript = skript;
    w.mainFrame = { executeJavaScript: skript, framesInSubtree: [] };
    w.setWindowOpenHandler = () => {};
    w.setUserAgent = () => {};
    w.isLoading = () => this.nacita;
    w.isDestroyed = () => this.pryc;
    w.getURL = () => this.url;
    w.loadURL = async (url: string) => {
      await this.pripraveno;
      if (this.pryc) return;
      this.nacita = true; this.url = url;
      await cekej('okno', this.id, 'otevri', { url });
    };
    this.webContents = w;
  }
  stav(udalost: string, url: string) {
    if (url) this.url = url;
    if (udalost === 'nacita') this.nacita = true;
    if (udalost === 'nacteno') { this.nacita = false; this.webContents.zavolej('did-finish-load'); }
    if (udalost === 'zavreno') this.zavri(false);
  }
  loadURL(url: string) { return this.webContents.loadURL(url); }
  isDestroyed() { return this.pryc; }
  isVisible() { return this.videt; }
  setTitle(t: string) { void cekej('okno', this.id, 'titulek', { text: t }).catch(() => {}); }
  show() { this.videt = true; void cekej('okno', this.id, 'ukaz', {}).catch(() => {}); }
  hide() { this.videt = false; void cekej('okno', this.id, 'schovej', {}).catch(() => {}); }
  focus() {} setMenu() {}
  destroy() { this.zavri(true); }
  close() { this.zavri(true); }
  private zavri(rekni: boolean) {
    if (this.pryc) return;
    this.pryc = true; okna.delete(this.id);
    if (rekni) void cekej('okno', this.id, 'zavri', {}).catch(() => {});
    this.zavolej('closed');
  }
}
(globalThis as any).__okno = (id: number, udalost: string, url: string) => okna.get(id)?.stav(udalost, url);
export default { app, BrowserWindow, shell, dialog, safeStorage, nativeImage, Notification };
