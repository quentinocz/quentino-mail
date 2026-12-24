import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  WebBadge, WebCarrier, WebClash, WebLink, WebPlan, WebPromoArea, WebSeason, WebText, WebTextsConfig, WebTextsState
} from '@shared/types';
import { BADGE_CSS, BADGE_LOOKS, badgeHtml } from '@shared/webbadges';
import { PROMO_CSS, PROMO_LOOKS, promoHtml, type PromoLook } from '@shared/webpromo';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';
import HelpButton from './HelpPanel';
import { inToolWindow } from '../toolwindows';

/**
 * Naplánované náhrady textů na e-shopu.
 *
 * ## Podle čeho je to postavené
 *
 * Vlevo je **plán** — všechno, co se chystá, běží nebo nedávno doběhlo,
 * seřazené v čase. To je ta otázka, která se v tomhle modulu ptá nejčastěji:
 * „co bude na webu příští týden?" Vpravo se edituje jedna změna.
 *
 * Změna je jeden časový úsek, ne jeden text. Na dovolenou se totiž mění
 * všechno najednou — box u produktu, horní lišta i bublina u objednávky —
 * a kdyby to byly tři samostatné záznamy, museli by se hlídat tři konce.
 *
 * ## Co se stane, když se okna překryjí
 *
 * Ptá se na to hned při psaní data, ne až při uložení. Změna, která
 * začíná dřív, se dá jedním kliknutím zkrátit tak, aby skončila minutu
 * před tou novou — to je ten případ „potřebuju to dřív, než skončí, co
 * jsem naplánoval minule".
 *
 * ## Jazyky
 *
 * Vyplňuje se česky; slovenština a angličtina jsou nepovinné a když
 * zůstanou prázdné, ukáže se na nich čeština. Lepší česká věta než prázdné
 * místo tam, kde má být informace o doručení.
 */

type Lang = 'cz' | 'sk' | 'en';

const LANGS: { id: Lang; label: string; hint: string }[] = [
  { id: 'cz', label: 'Česky', hint: 'quentino.cz' },
  { id: 'sk', label: 'Slovensky', hint: 'quentino.sk' },
  { id: 'en', label: 'English', hint: 'wearquentino.com' }
];

const emptyText = (): WebText => ({ cz: '', sk: '', en: '' });
const hasText = (t?: WebText) => !!(t && (t.cz || t.sk || t.en));

const PRODUCT_TEXTS = ['one', 'above', 'header', 'ship', 'delivery', 'pickup', 'below'] as const;

/**
 * Projde všechna textová políčka změny v pevném pořadí.
 *
 * Slouží dvěma věcem naráz — posbírat české texty na překlad a pak do těch
 * samých políček zapsat výsledek. Musí to být jedna funkce, protože **na
 * pořadí záleží**: kdyby se sbíralo jinak, než zapisovalo, doplnil by se
 * překlad expedice do řádku o osobním odběru.
 */
function walkTexts(plan: WebPlan, fn: (t: WebText) => WebText): WebPlan {
  const product: any = { ...plan.product };
  for (const key of PRODUCT_TEXTS) product[key] = fn(product[key]);
  return {
    ...plan,
    product,
    topbar: { ...plan.topbar, text: fn(plan.topbar.text) },
    // Adresy odkazů se nepřekládají — slovenský web má vlastní domény
    links: { ...plan.links, items: plan.links.items.map(one => ({ ...one, text: fn(one.text) })) },
    button: { ...plan.button, text: fn(plan.button.text) },
    // Kód a adresa odkazu se nepřekládají (kód je kód, adresa se dohledává)
    promo: (() => {
      const pr = plan.promo ?? blankPromo();
      return { ...pr, badge: fn(pr.badge), title: fn(pr.title), text: fn(pr.text), countLabel: fn(pr.countLabel), linkText: fn(pr.linkText) };
    })()
  };
}

/**
 * Co by slovenský a anglický web ukázal česky nebo poslal na český web.
 *
 * Jen u zapnutých oblastí — vypnutá oblast se na web neposílá. U odkazů se
 * hlídá **adresa**: text bez překladu se ukáže česky, ale odkaz bez
 * slovenské adresy vede Slováka na český web (a holá cesta „/akce" na
 * slovenské doméně na stránku, která tam není).
 */
export interface WebGap { where: string; what: string; langs: ('sk' | 'en')[]; kind: 'text' | 'href' }

function webGaps(plan: WebPlan): WebGap[] {
  const out: WebGap[] = [];
  const miss = (t: WebText) => (['sk', 'en'] as const).filter(l => !!t.cz.trim() && !t[l].trim());
  const add = (where: string, what: string, t: WebText, kind: WebGap['kind'] = 'text') => {
    const langs = miss(t);
    if (langs.length) out.push({ where, what, langs: [...langs], kind });
  };
  if (plan.product.on) {
    const nazvy: Record<string, string> = {
      one: 'jediný řádek', above: 'řádek nad boxem', header: 'nadpis', ship: 'expedice',
      delivery: 'doručení', pickup: 'osobní odběr', below: 'řádek pod boxem'
    };
    for (const key of PRODUCT_TEXTS) add('Box u produktu', nazvy[key], (plan.product as any)[key]);
  }
  if (plan.topbar.on) add('Horní lišta', 'text', plan.topbar.text);
  if (plan.links.on && plan.links.mode !== 'off') {
    plan.links.items.forEach((one, i) => {
      add(`Odkaz ${i + 1}`, 'text', one.text);
      add(`Odkaz ${i + 1}`, 'adresa', one.href, 'href');
    });
  }
  if (plan.button.on) add('Bublina u tlačítka', 'text', plan.button.text);
  if (plan.promo?.on) {
    const pr = plan.promo;
    add('Akční box', 'štítek', pr.badge);
    add('Akční box', 'nadpis', pr.title);
    add('Akční box', 'text', pr.text);
    if (pr.countdown !== 'none') add('Akční box', 'popisek odpočtu', pr.countLabel);
    add('Akční box', 'text odkazu', pr.linkText);
    if (pr.linkText.cz.trim()) add('Akční box', 'adresa odkazu', pr.linkHref, 'href');
  }
  return out;
}

/** Čas na hodinách v podobě, kterou chce `datetime-local`. */
function localNow(offsetMinutes = 0): string {
  const d = new Date(Date.now() + offsetMinutes * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function blankPromo(): WebPromoArea {
  const l = PROMO_LOOKS.sleva;
  return {
    on: false, look: 'sleva', layout: 'kompakt', align: 'center', deco: '', decoOpacity: 0.25, decoMotion: 'static', bg: l.bg, fg: l.fg, accent: l.accent, border: l.border, icon: l.icon,
    badge: emptyText(), title: emptyText(), text: emptyText(), code: emptyText(),
    countdown: 'end', countTo: '', countToMs: 0, countLabel: { cz: 'Akce končí za', sk: 'Akcia končí o', en: 'Ends in' },
    linkText: emptyText(), linkHref: emptyText()
  };
}

function blankPlan(): WebPlan {
  return {
    id: '',
    name: '',
    from: localNow(),
    // Den je nejčastější délka; přepsat se dá hned vedle
    to: localNow(24 * 60),
    fromMs: 0,
    toMs: 0,
    off: false,
    product: {
      on: false, one: emptyText(), above: emptyText(), header: emptyText(), hideHeader: false,
      ship: emptyText(), delivery: emptyText(), pickup: emptyText(), shipFrom: '',
      hideShip: false, hideDelivery: false, hidePickup: false, below: emptyText()
    },
    topbar: { on: false, text: emptyText() },
    links: { on: false, mode: 'add', items: [] },
    button: { on: false, text: emptyText() },
    promo: blankPromo()
  };
}

/** „2026-09-21" jako „21. 9." — do vysvětlující věty, ne do hodnoty */
function dayLabel(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${+m[3]}. ${+m[2]}.` : iso;
}

function whenLabel(plan: WebPlan): string {
  const nice = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(s);
    return m ? `${+m[3]}. ${+m[2]}. ${m[1].slice(2)} ${m[4]}:${m[5]}` : s;
  };
  return `${nice(plan.from)} – ${nice(plan.to)}`;
}

type Phase = 'off' | 'live' | 'soon' | 'done';

function phaseOf(plan: WebPlan): Phase {
  if (plan.off) return 'off';
  const now = Date.now();
  if (now < plan.fromMs) return 'soon';
  if (now > plan.toMs) return 'done';
  return 'live';
}

const PHASES: Record<Phase, string> = {
  live: 'běží', soon: 'naplánováno', done: 'skončilo', off: 'vypnuto'
};

/** Které oblasti změna nastavuje — do řádku v seznamu. */
function areasOf(plan: WebPlan): string[] {
  const out: string[] = [];
  if (plan.product.on) out.push('produkt');
  if (plan.topbar.on) out.push('horní lišta');
  if (plan.links.on) out.push(plan.links.mode === 'off' ? 'odkazy skryté' : 'odkazy');
  if (plan.button.on) out.push('bublina');
  if (plan.promo?.on) out.push('akční box');
  return out;
}

/* ---------- políčko na jeden text ---------- */

function TextField({ label, hint, value, lang, onChange, rows = 1 }: {
  label: string;
  hint?: string;
  value: WebText;
  lang: Lang;
  onChange: (next: WebText) => void;
  rows?: number;
}) {
  /*
   * Čeština je základ, ostatní jazyky na ni padají zpátky. Když je česky
   * něco napsané a slovensky ne, ukáže se to jako našeptaná hodnota —
   * jinak by se dalo lehko přehlédnout, že Slováci uvidí češtinu.
   */
  const fallback = lang !== 'cz' && !value[lang] && value.cz ? value.cz : '';
  return (
    <div className="field wt-field">
      <label>{label}</label>
      {rows > 1 ? (
        <textarea
          rows={rows}
          value={value[lang]}
          placeholder={fallback || hint || ''}
          onChange={e => onChange({ ...value, [lang]: e.target.value })}
        />
      ) : (
        <input
          value={value[lang]}
          placeholder={fallback || hint || ''}
          onChange={e => onChange({ ...value, [lang]: e.target.value })}
        />
      )}
      {fallback && <span className="desc">Prázdné — ukáže se český text.</span>}
    </div>
  );
}

/**
 * Adresa odkazu ve třech jazycích.
 *
 * Slovenská a anglická adresa se **nepíší, ale dohledávají**: stejná stránka
 * má v každém trhu jiný slug („/sleva-na-svatebni-objednavky" ×
 * „/zlava-na-svadobne-objednavky"). Po vyplnění české adresy se aplikace
 * zeptá té stránky na přepínač jazyků — stejně jako u bannerů. Dřív se
 * adresy nepřekládaly vůbec a slovenský web posílal na český.
 */
function HrefField({ value, lang, onChange, onResolve, note }: {
  value: WebText;
  lang: Lang;
  onChange: (next: WebText) => void;
  /** Česká adresa se dopsala — `changed` = jiná než při vstupu do pole */
  onResolve: (changed: boolean) => void;
  note: string;
}) {
  const [startValue, setStartValue] = useState('');
  const chybi = (['sk', 'en'] as const).filter(l => !!value.cz.trim() && !value[l].trim());
  return (
    <div className="field wt-field">
      <label>Odkaz {lang !== 'cz' && <small>(dohledaný z české stránky)</small>}</label>
      <input
        value={value[lang]}
        placeholder={lang === 'cz' ? 'https://www.quentino.cz/… nebo /cesta' : (value.cz ? 'zatím nedohledáno' : '')}
        onFocus={() => setStartValue(value.cz)}
        onBlur={() => { if (lang === 'cz' && value.cz.trim()) onResolve(value.cz !== startValue); }}
        onChange={e => onChange({ ...value, [lang]: e.target.value })}
      />
      <span className="wt-href-state">
        {(['sk', 'en'] as const).map(l => (
          <span key={l} className={`wt-href-chip ${!value.cz ? '' : value[l] ? 'ok' : 'miss'}`}
            title={value[l] || (value.cz ? 'Adresa chybí — na tomhle webu by odkaz vedl na český web' : '')}>
            {l.toUpperCase()} {value.cz ? (value[l] ? '✓' : 'chybí') : '—'}
          </span>
        ))}
        {chybi.length > 0 && lang === 'cz' && <button type="button" className="linkish" onClick={() => onResolve(false)}>dohledat</button>}
        {note && <span className="desc">{note}</span>}
      </span>
    </div>
  );
}

/* ---------- jedna oblast ---------- */

function Area({ title, hint, on, onToggle, children }: {
  title: string;
  hint: string;
  on: boolean;
  onToggle: (on: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <section className={`wt-area ${on ? 'on' : ''}`}>
      <label className="wt-area-head">
        <input type="checkbox" checked={on} onChange={e => onToggle(e.target.checked)} />
        <span>
          <b>{title}</b>
          <small>{hint}</small>
        </span>
      </label>
      {on && <div className="wt-area-body">{children}</div>}
    </section>
  );
}

/**
 * Akční box u produktu: mezi boxem o doručení a cenou s košíkem.
 *
 * Patrik (30. 11.): „modulární box s možností nastavit text, případně
 * slevový kód ke kopírování, odpočet, upravit barvu pozadí/okraj boxu…
 * mobile first UI/UX". Vlevo se vyplňuje, vpravo je živý náhled v šířce
 * telefonu se stejným CSS, jaké dostane e-shop.
 */
function PromoArea({ promo, lang, konecMs, onChange }: {
  promo: WebPromoArea;
  lang: Lang;
  /** Konec změny („2026-11-30T23:59") — pro náhled odpočtu „do konce změny" */
  konecMs: string;
  onChange: (next: WebPromoArea) => void;
}) {
  const put = (patch: Partial<WebPromoArea>) => onChange({ ...promo, ...patch });
  const [sirka, setSirka] = useState<360 | 560>(360);
  const pick = (t: WebText) => (t[lang] || t.cz || '').trim();
  const cil = promo.countdown === 'end' ? Date.parse(konecMs) : promo.countdown === 'date' ? Date.parse(promo.countTo) : NaN;
  const html = promoHtml({
    bg: promo.bg, fg: promo.fg, accent: promo.accent, border: promo.border, icon: promo.icon,
    badge: pick(promo.badge), title: pick(promo.title), text: pick(promo.text), code: pick(promo.code),
    countLabel: pick(promo.countLabel), linkText: pick(promo.linkText),
    odpocet: Number.isFinite(cil) ? Math.max(0, cil - Date.now()) : null,
    layout: promo.layout, align: promo.align, deco: promo.deco, decoOpacity: promo.decoOpacity, decoMotion: promo.decoMotion
  }, lang);
  const doc = `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:12px;background:#fff;font:15px/1.4 system-ui,sans-serif}`
    + `.ukazka{background:#ececec;padding:12px 14px;margin-bottom:12px;font-size:13px;color:#333}${PROMO_CSS}</style>`
    + `<div class="ukazka"><b>PŘEDPOKLÁDANÝ STAV DORUČENÍ:</b><br>✅ Expedice: ihned · ✅ Doručení: zítra</div>${html}`
    + `<div class="ukazka" style="text-align:center;margin:12px 0 0"><b style="font-size:20px">1 249 Kč</b><br>Do košíku</div>`;
  return (
    <Area
      title="Akční box u produktu"
      hint="Mezi boxem o doručení a cenou — Black Friday, doručení do Vánoc, sleva s kódem"
      on={promo.on}
      onToggle={on => put({ on })}
    >
      <div className="wt-promo">
        <div className="wt-promo-pole">
          <div className="field">
            <label>Vzhled</label>
            <div className="pk-seg wt-promo-vzhled" role="group" aria-label="Vzhled">
              {(Object.keys(PROMO_LOOKS) as PromoLook[]).map(k => {
                const l = PROMO_LOOKS[k];
                return (
                  <button key={k} type="button" className={`pk-seg-btn ${promo.look === k ? 'on' : ''}`}
                    onClick={() => {
                      /* Ikonu a dekoraci předvolba přepíše, jen když jsou prázdné nebo z jiné předvolby — vlastní zůstane */
                      const zPredvolby = (v: string, pole: 'icon' | 'deco') => !v || Object.values(PROMO_LOOKS).some(one => one[pole] === v);
                      put({
                        look: k, bg: l.bg, fg: l.fg, accent: l.accent, border: l.border,
                        icon: zPredvolby(promo.icon, 'icon') ? l.icon : promo.icon,
                        ...(zPredvolby(promo.deco ?? '', 'deco') ? { deco: l.deco, decoMotion: l.decoMotion } : {})
                      });
                    }}>
                    <i className="wt-promo-vzor" style={{ background: l.bg, borderColor: l.border, color: l.accent }}>●</i> {l.nazev}
                  </button>
                );
              })}
              <button type="button" className={`pk-seg-btn ${promo.look === 'vlastni' ? 'on' : ''}`} onClick={() => put({ look: 'vlastni' })}>Vlastní</button>
            </div>
          </div>
          {/* Patrik (1. 12.): „zabírá to moc prostoru… šetřivé zobrazení… více možností" */}
          <div className="field">
            <label>Rozložení</label>
            <div className="pk-seg wt-promo-rozlozeni" role="group" aria-label="Rozložení">
              {([['plne', 'Plné', 'Velký box: štítek, nadpis, text, kód přes celou šířku, odpočet v dlaždicích'],
                ['kompakt', 'Úsporné', 'Štítek s nadpisem v řádku, kód a odpočet vedle sebe — zhruba poloviční výška'],
                ['pruh', 'Pruh', 'Jen nadpis, kód a čas v jednom pruhu; text se neukazuje']] as const).map(([id, nazev, tip]) => (
                <button key={id} type="button" className={`pk-seg-btn ${(promo.layout ?? 'plne') === id ? 'on' : ''}`} data-tip={tip}
                  onClick={() => put({ layout: id })}>{nazev}</button>
              ))}
            </div>
          </div>
          <div className="wt-promo-dvoje">
            <div className="field">
              <label>Zarovnání</label>
              <div className="pk-seg" role="group" aria-label="Zarovnání">
                <button type="button" className={`pk-seg-btn ${promo.align !== 'left' ? 'on' : ''}`} onClick={() => put({ align: 'center' })}>Na střed</button>
                <button type="button" className={`pk-seg-btn ${promo.align === 'left' ? 'on' : ''}`} onClick={() => put({ align: 'left' })}>Vlevo</button>
              </div>
            </div>
          </div>
          {/* Patrik (1. 12.): „emoji do pozadí s možností nastavit průhlednost… padající vločky" */}
          <div className="field wt-promo-deco">
            <label>Dekorace v pozadí <small className="desc">— emoji, jedno i víc; prázdné = bez dekorace</small></label>
            <div className="wt-promo-deco-radek">
              <input value={promo.deco ?? ''} maxLength={24} placeholder="❄️" aria-label="Emoji v pozadí"
                onChange={e => put({ deco: e.target.value })} />
              {['❄️', '❄️⭐', '🎄🎁', '⭐', '🖤', '💸', '❤️', '🍂'].map(v => (
                <button key={v} type="button" className={`wt-promo-emoji ${promo.deco === v ? 'on' : ''}`} onClick={() => put({ deco: v })}>{v}</button>
              ))}
            </div>
            {(promo.deco ?? '').trim() && (
              <div className="wt-promo-deco-radek">
                <div className="pk-seg" role="group" aria-label="Pohyb dekorace">
                  <button type="button" className={`pk-seg-btn ${promo.decoMotion !== 'fall' ? 'on' : ''}`} onClick={() => put({ decoMotion: 'static' })}>Rozházené</button>
                  <button type="button" className={`pk-seg-btn ${promo.decoMotion === 'fall' ? 'on' : ''}`} onClick={() => put({ decoMotion: 'fall' })}>Padající</button>
                </div>
                <label className="wt-promo-pruhlednost">
                  Viditelnost
                  <input type="range" min={0.05} max={0.8} step={0.05} value={promo.decoOpacity ?? 0.25}
                    onChange={e => put({ decoOpacity: Number(e.target.value) })} aria-label="Viditelnost dekorace" />
                  <span>{Math.round((promo.decoOpacity ?? 0.25) * 100)} %</span>
                </label>
              </div>
            )}
          </div>
          <div className="wt-promo-barvy">
            {([['bg', 'Pozadí'], ['fg', 'Písmo'], ['accent', 'Zvýraznění'], ['border', 'Okraj']] as const).map(([k, nazev]) => (
              <label key={k} className="wt-promo-barva">
                <input type="color" value={promo[k]} onChange={e => put({ [k]: e.target.value, look: 'vlastni' } as Partial<WebPromoArea>)} />
                {nazev}
              </label>
            ))}
            <label className="wt-promo-barva">
              <input className="wt-promo-ikona" value={promo.icon} maxLength={8} placeholder="🏷️"
                onChange={e => put({ icon: e.target.value })} aria-label="Ikona" />
              Ikona
            </label>
          </div>
          <TextField label="Štítek" lang={lang} value={promo.badge} hint="BLACK FRIDAY · −20 % · Jen do neděle"
            onChange={badge => put({ badge })} />
          <TextField label="Nadpis" lang={lang} value={promo.title} hint="Sleva 20 % na všechny kšandy"
            onChange={title => put({ title })} />
          <TextField label="Text" rows={2} lang={lang} value={promo.text}
            hint="Zadej kód v košíku. Platí i na zlevněné zboží, **doprava zdarma** nad 1 500 Kč."
            onChange={t => put({ text: t })} />
          <TextField label="Slevový kód ke zkopírování" lang={lang} value={promo.code} hint="BLACK20"
            onChange={code => put({ code })} />
          <div className="wt-promo-odpocet">
            <div className="field">
              <label>Odpočet</label>
              <select value={promo.countdown} onChange={e => put({ countdown: e.target.value as WebPromoArea['countdown'] })}>
                <option value="none">Bez odpočtu</option>
                <option value="end">Do konce změny</option>
                <option value="date">Do vlastního času</option>
              </select>
            </div>
            {promo.countdown === 'date' && (
              <div className="field">
                <label>Odpočítává se do</label>
                <input type="datetime-local" value={promo.countTo} onChange={e => put({ countTo: e.target.value })} />
              </div>
            )}
          </div>
          {promo.countdown !== 'none' && (
            <TextField label="Popisek odpočtu" lang={lang} value={promo.countLabel} hint="Akce končí za"
              onChange={countLabel => put({ countLabel })} />
          )}
          <TextField label="Odkaz — text" lang={lang} value={promo.linkText} hint="Všechny zlevněné kšandy"
            onChange={linkText => put({ linkText })} />
          {pick(promo.linkText) && (
            <TextField label="Odkaz — adresa" lang={lang} value={promo.linkHref} hint="https://www.quentino.cz/black-friday"
              onChange={linkHref => put({ linkHref })} />
          )}
        </div>
        <div className="wt-promo-nahled">
          <div className="pk-seg" role="group" aria-label="Šířka náhledu">
            <button type="button" className={`pk-seg-btn ${sirka === 360 ? 'on' : ''}`} onClick={() => setSirka(360)}>Mobil</button>
            <button type="button" className={`pk-seg-btn ${sirka === 560 ? 'on' : ''}`} onClick={() => setSirka(560)}>Počítač</button>
          </div>
          <iframe title="Náhled akčního boxu" srcDoc={doc} style={{ width: sirka, maxWidth: '100%' }} sandbox="allow-same-origin" />
          <small className="desc">Tak to uvidí zákazník mezi boxem o doručení a cenou. Kód se zkopíruje ťuknutím.</small>
        </div>
      </div>
    </Area>
  );
}

/* ---------- odznaky u dopravců ---------- */

function blankBadge(): WebBadge {
  const y = new Date().getFullYear();
  return {
    id: '', name: '', off: false,
    text: { cz: '🎄 Doručíme do Vánoc', sk: '', en: '' }, note: emptyText(),
    look: 'vanoce', bg: BADGE_LOOKS.vanoce.bg, fg: BADGE_LOOKS.vanoce.fg,
    carriers: [], when: 'rocne',
    from: `${y}-12-01T00:00`, to: `${y}-12-18T23:59`, fromMs: 0, toMs: 0,
    fromDay: 1, fromMonth: 12, toDay: 18, toMonth: 12
  };
}

function badgeWhen(b: WebBadge): string {
  if (b.when === 'rocne') return `každý rok ${b.fromDay}. ${b.fromMonth}. – ${b.toDay}. ${b.toMonth}.`;
  if (b.when === 'termin') return `${dayLabel(b.from)} – ${dayLabel(b.to)}`;
  return 'pořád';
}

/** Běží odznak právě teď? (stejné pravidlo jako skript na e-shopu) */
function badgeLive(b: WebBadge): boolean {
  if (b.off) return false;
  const now = new Date();
  if (b.when === 'termin') return Date.parse(b.from) <= now.getTime() && now.getTime() <= Date.parse(b.to) + 59_999;
  if (b.when === 'rocne') {
    const v = (now.getMonth() + 1) * 100 + now.getDate();
    const od = b.fromMonth * 100 + b.fromDay;
    const dk = b.toMonth * 100 + b.toDay;
    return od <= dk ? v >= od && v <= dk : v >= od || v <= dk;
  }
  return true;
}

/**
 * Odznaky u dopravců v košíku (krok 2 — výběr dopravy).
 *
 * Patrik (18. 12.): „přidat badge k jednotlivým dopravcům, např. garance
 * doručení do Vánoc… více různých badge a nastavit, u kterých dopravců".
 * Vlevo seznam odznaků, vpravo úprava a živý náhled řádků dopravy v šířce
 * telefonu se stejným CSS, jaké dostane e-shop (mobile-first).
 */
function BadgesTab({ state, busy, setBusy, onState }: {
  state: WebTextsState | null;
  busy: string;
  setBusy: (b: string) => void;
  onState: (next: WebTextsState, message?: string) => void;
}) {
  const toast = useToast();
  const [draft, setDraft] = useState<WebBadge | null>(null);
  const [lang, setLang] = useState<Lang>('cz');
  const [hledat, setHledat] = useState('');
  const [vlozit, setVlozit] = useState<string | null>(null);
  const [sirka, setSirka] = useState<360 | 560>(360);
  const badges = state?.badges ?? [];
  const carriers = state?.carriers ?? [];
  const byId = useMemo(() => new Map(carriers.map(c => [c.id, c])), [carriers]);
  const set = (patch: Partial<WebBadge>) => setDraft(d => (d ? { ...d, ...patch } : d));

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    try { await fn(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };

  const save = () => run('ukládám', async () => {
    if (!draft) return;
    const next = await api.webtexts.saveBadge(draft);
    onState(next, next.error ? undefined : 'Odznak je uložený a vystavený na web.');
    setDraft(null);
  });
  const remove = (b: WebBadge) => run('mažu', async () => {
    if (!window.confirm(`Smazat odznak „${b.name || b.text.cz}"?`)) return;
    onState(await api.webtexts.deleteBadge(b.id), 'Odznak smazán.');
    if (draft?.id === b.id) setDraft(null);
  });
  const toggle = (b: WebBadge) => run('ukládám', async () => {
    onState(await api.webtexts.toggleBadge(b.id, !b.off), b.off ? 'Odznak zapnutý.' : 'Odznak vypnutý.');
    if (draft?.id === b.id) setDraft({ ...draft, off: !b.off });
  });
  const translate = () => run('překládám', async () => {
    if (!draft) return;
    const [t, n] = await api.webtexts.translate([draft.text.cz, draft.note.cz]);
    set({
      text: { ...draft.text, sk: draft.text.sk || t.sk, en: draft.text.en || t.en },
      note: { ...draft.note, sk: draft.note.sk || n.sk, en: draft.note.en || n.en }
    });
  });
  const zAdministrace = () => run('načítám dopravy z administrace', async () => {
    const res = await api.webtexts.carriersFromAdmin();
    onState(res.state, `Načteno ${res.found} doprav${res.added ? `, ${res.added} nových` : ''}.`);
  });
  const zeStranky = () => run('čtu stránku', async () => {
    const res = await api.webtexts.carriersFromPage(vlozit ?? '');
    onState(res.state, `Nalezeno ${res.found} doprav${res.added ? `, ${res.added} nových` : ''}.`);
    setVlozit(null);
  });

  const q = hledat.trim().toLowerCase();
  const vyber = carriers.filter(c => !q || `${c.name} ${c.typ} ${c.id}`.toLowerCase().includes(q));
  const pick = (t: WebText) => (t[lang] || t.cz || '').trim();

  /* Náhled: vybraní dopravci (nejvýš 4) a pod nimi jeden bez odznaku, ať je vidět rozdíl */
  const ukazka = draft ? [
    ...draft.carriers.map(id => byId.get(id)).filter(Boolean).slice(0, 4) as WebCarrier[],
    ...carriers.filter(c => !draft.carriers.includes(c.id)).slice(0, 1)
  ] : [];
  const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const odznak = draft ? badgeHtml({ text: pick(draft.text), note: pick(draft.note), bg: draft.bg, fg: draft.fg }) : '';
  const doc = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>`
    + `body{margin:0;padding:14px 12px;background:#fff;font:14px/1.4 system-ui,sans-serif;color:#222}`
    + `h2{font-size:17px;margin:0 0 8px}table{width:100%;border-collapse:collapse}`
    + `td{padding:11px 6px;border-top:1px solid #e6e6e6;vertical-align:top}`
    + `.r{width:18px;padding-right:0}.r i{display:block;width:16px;height:16px;border:2px solid #999;border-radius:50%;margin-top:1px}`
    + `tr.a .r i{border-color:#111;background:radial-gradient(#111 45%,transparent 50%)}tr.a td{font-weight:700}`
    + `.c{text-align:right;white-space:nowrap;font-weight:700}.l{max-height:18px;vertical-align:text-bottom;margin-left:4px}`
    + `@media(max-width:575px){.l{display:none}}${BADGE_CSS}</style><h2>1. Vyberte dopravu</h2><table>`
    + ukazka.map((c, i) => `<tr class="${i === 0 ? 'a' : ''}"><td class="r"><i></i></td><td class="order-td-label">${esc(c.name)}`
      + `${c.logo ? `<img class="l" src="${esc(c.logo)}" alt="">` : ''}`
      + `${draft!.carriers.includes(c.id) && odznak ? `<div class="q-sbadges">${odznak}</div>` : ''}</td>`
      + `<td class="c">Zdarma</td></tr>`).join('')
    + `</table>`;

  return (
    <div className="wt-body">
      {/* Stejné CSS jako na e-shopu — kvůli odznakům v seznamu vlevo */}
      <style>{BADGE_CSS}</style>
      <aside className="wt-list">
        <button className="btn" onClick={() => { setDraft(blankBadge()); setLang('cz'); }} disabled={!!busy}>
          <Icon name="plus" size={14} /> Nový odznak
        </button>
        {badges.length === 0 && (
          <p className="desc" style={{ padding: '10px 2px' }}>
            Odznak se ukáže v košíku pod názvem vybraných dopravců — třeba „🎄 Doručíme do Vánoc" u PPL a Zásilkovny.
          </p>
        )}
        {badges.map(b => {
          const phase = b.off ? 'off' : badgeLive(b) ? 'live' : 'soon';
          return (
            <button key={b.id} className={`wt-row ${phase} ${draft?.id === b.id ? 'sel' : ''}`}
              onClick={() => { setDraft(b); setLang('cz'); }}>
              <span className="wt-row-top">
                <b>{b.name || b.text.cz || 'Beze jména'}</b>
                <em className={`wt-badge ${phase}`}>{b.off ? 'vypnuto' : phase === 'live' ? 'teď na webu' : 'čeká'}</em>
              </span>
              <span className="wt-sbadge-mini" dangerouslySetInnerHTML={{ __html: badgeHtml({ text: b.text.cz, note: '', bg: b.bg, fg: b.fg }) }} />
              <span className="desc">{badgeWhen(b)}</span>
              <span className="wt-chips">
                {b.carriers.slice(0, 4).map(id => <em key={id}>{byId.get(id)?.name ?? `#${id}`}</em>)}
                {b.carriers.length > 4 && <em>+{b.carriers.length - 4}</em>}
              </span>
            </button>
          );
        })}
      </aside>

      <div className="wt-edit">
        {!draft ? (
          <div className="empty-state" style={{ padding: '40px 10px' }}>
            <div className="big">🚚</div>
            <p>Vyber odznak vlevo, nebo založ nový.</p>
            <p className="desc">
              Dopravců je v seznamu {carriers.length}. Když v e-shopu nějaký přibude, načti je znovu
              (dole u výběru dopravců).
            </p>
          </div>
        ) : (
          <div className="wt-promo">
            <div className="wt-promo-pole">
              <div className="field">
                <label>Interní název</label>
                <input value={draft.name} placeholder="Vánoce 2026 — PPL a Zásilkovna"
                  onChange={e => set({ name: e.target.value })} />
              </div>

              <div className="tabs wt-langs">
                {LANGS.map(l => (
                  <button key={l.id} className={`tab ${lang === l.id ? 'active' : ''}`} onClick={() => setLang(l.id)}>
                    {l.label} <small>{l.hint}</small>
                  </button>
                ))}
                <span className="wt-spacer" />
                <button className="btn ghost" onClick={translate} disabled={!!busy || !draft.text.cz}>
                  <Icon name="globe" size={14} /> Přeložit do SK a EN
                </button>
              </div>
              <TextField label="Text odznaku" lang={lang} value={draft.text} hint="🎄 Doručíme do Vánoc"
                onChange={text => set({ text })} />
              <TextField label="Dovětek (nepovinné, menším písmem)" lang={lang} value={draft.note}
                hint="při objednání do 19. 12." onChange={note => set({ note })} />
              <span className="desc">Krátce — na telefonu je řádek úzký. Emoji a <code>**tučně**</code> fungují.</span>

              <div className="field">
                <label>Barva</label>
                <div className="pk-seg wt-promo-vzhled" role="group" aria-label="Barva">
                  {(Object.keys(BADGE_LOOKS) as (keyof typeof BADGE_LOOKS)[]).map(k => (
                    <button key={k} type="button" className={`pk-seg-btn ${draft.look === k ? 'on' : ''}`}
                      onClick={() => set({ look: k, bg: BADGE_LOOKS[k].bg, fg: BADGE_LOOKS[k].fg })}>
                      <i className="wt-promo-vzor" style={{ background: BADGE_LOOKS[k].bg, color: BADGE_LOOKS[k].fg }}>A</i>
                      {BADGE_LOOKS[k].nazev}
                    </button>
                  ))}
                </div>
                <div className="wt-promo-barvy">
                  <label className="wt-promo-barva">
                    <input type="color" value={draft.bg} onChange={e => set({ bg: e.target.value, look: 'vlastni' })} /> Pozadí
                  </label>
                  <label className="wt-promo-barva">
                    <input type="color" value={draft.fg} onChange={e => set({ fg: e.target.value, look: 'vlastni' })} /> Písmo
                  </label>
                </div>
              </div>

              <div className="field">
                <label>Kdy se ukazuje</label>
                <div className="pk-seg" role="group" aria-label="Kdy">
                  <button type="button" className={`pk-seg-btn ${draft.when === 'rocne' ? 'on' : ''}`} onClick={() => set({ when: 'rocne' })}>Každý rok</button>
                  <button type="button" className={`pk-seg-btn ${draft.when === 'termin' ? 'on' : ''}`} onClick={() => set({ when: 'termin' })}>Jednou od–do</button>
                  <button type="button" className={`pk-seg-btn ${draft.when === 'vzdy' ? 'on' : ''}`} onClick={() => set({ when: 'vzdy' })}>Pořád</button>
                </div>
              </div>
              {draft.when === 'rocne' && (
                <div className="wt-season">
                  {([['from', 'Od (den a měsíc)'], ['to', 'Do (den a měsíc, včetně)']] as const).map(([k, nazev]) => (
                    <div className="field" key={k}>
                      <label>{nazev}</label>
                      <div className="wt-daymonth">
                        <input type="number" min={1} max={31} value={draft[`${k}Day`]}
                          onChange={e => set({ [`${k}Day`]: Number(e.target.value) } as Partial<WebBadge>)} />
                        <span>.</span>
                        <input type="number" min={1} max={12} value={draft[`${k}Month`]}
                          onChange={e => set({ [`${k}Month`]: Number(e.target.value) } as Partial<WebBadge>)} />
                        <span>.</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {draft.when === 'termin' && (
                <div className="wt-season">
                  <div className="field">
                    <label>Od</label>
                    <input type="datetime-local" value={draft.from} onChange={e => set({ from: e.target.value })} />
                  </div>
                  <div className="field">
                    <label>Do</label>
                    <input type="datetime-local" value={draft.to} onChange={e => set({ to: e.target.value })} />
                  </div>
                </div>
              )}
              <span className="desc">
                {draft.when === 'rocne' ? 'Platí každý rok ve stejném období — na Vánoce se nemusí pokaždé zakládat znovu. Datum v textu se ale samo nemění.'
                  : draft.when === 'termin' ? 'Pražský čas, na minutu přesně; konec je včetně své minuty.'
                    : 'Odznak je vidět, dokud ho nevypneš.'}
              </span>

              <div className="field">
                <label>U kterých dopravců ({draft.carriers.length} vybráno)</label>
                <input value={hledat} placeholder="Hledat — PPL, Zásilkovna, Packeta…" onChange={e => setHledat(e.target.value)} />
                <div className="wt-carriers">
                  {vyber.map(c => (
                    <label key={c.id} className={`wt-carrier ${draft.carriers.includes(c.id) ? 'on' : ''}`}>
                      <input type="checkbox" checked={draft.carriers.includes(c.id)}
                        onChange={e => set({
                          carriers: e.target.checked ? [...draft.carriers, c.id] : draft.carriers.filter(x => x !== c.id)
                        })} />
                      {c.logo ? <img src={c.logo} alt="" /> : <span className="wt-carrier-nologo" />}
                      <span>
                        <b>{c.name}</b>
                        <small>{[c.typ, c.cena, c.countries.length ? c.countries.join(', ').toUpperCase() : '', `#${c.id}`].filter(Boolean).join(' · ')}</small>
                      </span>
                    </label>
                  ))}
                  {vyber.length === 0 && <p className="desc">Nic neodpovídá hledání.</p>}
                </div>
                <div className="wt-foot">
                  <button className="btn ghost" onClick={zAdministrace} disabled={!!busy}
                    data-tip="Otevře na pozadí Nastavení → Doprava v administraci Upgates a přečte seznam">
                    <Icon name="refresh" size={13} /> Načíst z administrace
                  </button>
                  <button className="btn ghost" onClick={() => setVlozit('')} disabled={!!busy}>
                    <Icon name="copy" size={13} /> Vložit stránku…
                  </button>
                </div>
                {vlozit !== null && (
                  <div className="field">
                    <textarea rows={4} value={vlozit} autoFocus
                      placeholder="Vlož HTML stránky Nastavení → Doprava z administrace, nebo kroku 2 košíku (pravé tlačítko → Prozkoumat → Copy outerHTML)"
                      onChange={e => setVlozit(e.target.value)} />
                    <div className="wt-foot">
                      <button className="btn" onClick={zeStranky} disabled={!!busy || !vlozit.trim()}>Přečíst dopravce</button>
                      <button className="btn ghost" onClick={() => setVlozit(null)}>Zrušit</button>
                    </div>
                  </div>
                )}
              </div>

              <div className="wt-foot">
                {draft.id && (
                  <>
                    <button className="btn ghost" onClick={() => toggle(draft)} disabled={!!busy}>
                      {draft.off ? 'Zapnout' : 'Vypnout'}
                    </button>
                    <button className="btn ghost danger" onClick={() => remove(draft)} disabled={!!busy}>
                      <Icon name="trash" size={13} /> Smazat
                    </button>
                  </>
                )}
                <span className="wt-spacer" />
                <button className="btn ghost" onClick={() => setDraft(null)} disabled={!!busy}>Zavřít</button>
                <button className="btn primary" onClick={save} disabled={!!busy || !state?.config.ready}>
                  <Icon name="save" size={14} /> Uložit a vystavit
                </button>
              </div>
            </div>

            <div className="wt-promo-nahled">
              <div className="pk-seg" role="group" aria-label="Šířka náhledu">
                <button type="button" className={`pk-seg-btn ${sirka === 360 ? 'on' : ''}`} onClick={() => setSirka(360)}>Mobil</button>
                <button type="button" className={`pk-seg-btn ${sirka === 560 ? 'on' : ''}`} onClick={() => setSirka(560)}>Počítač</button>
              </div>
              <iframe title="Náhled odznaku v košíku" srcDoc={doc} style={{ width: sirka, maxWidth: '100%' }} sandbox="allow-same-origin" />
              <small className="desc">
                {ukazka.length ? 'Tak to uvidí zákazník v kroku 2 košíku (výběr dopravy). Odznak je pod názvem, aby se na telefonu nic nemačkalo.'
                  : 'Vyber dopravce — v náhledu se ukážou s odznakem.'}
              </small>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function WebTextsModal({ onClose }: { onClose: () => void }) {
  // Ve vlastním okně nekreslíme ovládání okna — to má okno svoje
  const okno = inToolWindow();
  const toast = useToast();
  const [state, setState] = useState<WebTextsState | null>(null);
  const [draft, setDraft] = useState<WebPlan | null>(null);
  const [lang, setLang] = useState<Lang>('cz');
  /* Odkud se adresa odkazu vzala — „podle e-shopu" je jistota, „jen doménou" dohad */
  const [hrefNotes, setHrefNotes] = useState<Record<number, string>>({});
  /* Uložení čeká na rozhodnutí, protože něco chybí ve slovenštině nebo angličtině */
  const [hlidka, setHlidka] = useState(false);
  const [clashes, setClashes] = useState<WebClash[]>([]);
  const [busy, setBusy] = useState('');
  const [tab, setTab] = useState<'plan' | 'xmas' | 'badges' | 'setup'>('plan');
  const [key, setKey] = useState('');
  const [config, setConfig] = useState<WebTextsConfig | null>(null);
  const [xmas, setXmas] = useState<WebSeason | null>(null);
  const timer = useRef<number | null>(null);

  const load = useCallback(async () => {
    setBusy('načítám');
    try {
      const next = await api.webtexts.load();
      setState(next);
      setConfig(next.config);
      setXmas(next.season);
      if (!next.config.ready) setTab('setup');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  /* Vystavení na pozadí (po chvilkové chybě úložiště) — hláška zmizí sama */
  useEffect(() => api.on('webtexts:changed', () => { api.webtexts.state().then(setState).catch(() => {}); }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  /*
   * Překryv se hlídá při psaní, ne až u tlačítka Uložit. Zjistit až po
   * uložení, že to koliduje, znamená vracet se a přepisovat datum, které
   * člověk zrovna vymyslel.
   */
  useEffect(() => {
    if (!draft) { setClashes([]); return; }
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(async () => {
      try {
        setClashes(await api.webtexts.clashes(draft));
      } catch {
        setClashes([]);
      }
    }, 250);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [draft?.from, draft?.to, draft?.id]);

  const plans = state?.plans ?? [];
  const shortenable = useMemo(() => clashes.filter(c => c.shortenTo), [clashes]);

  const apply = (next: WebTextsState, message?: string) => {
    setState(next);
    setConfig(next.config);
    setXmas(next.season);
    if (next.error) toast(next.error, 'error');
    else if (message) toast(message);
  };

  const saveNow = async (what: WebPlan | null = draft) => {
    if (!what) return;
    setHlidka(false);
    setBusy('ukládám');
    try {
      const next = await api.webtexts.save(what);
      apply(next, next.error ? undefined : 'Změna je uložená a vystavená na web.');
      setDraft(null);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  /* Uložení s hlídkou: chybí-li překlad nebo adresa, nejdřív se zeptá */
  const save = () => {
    if (!draft) return;
    if (webGaps(draft).length) { setHlidka(true); return; }
    void saveNow(draft);
  };

  const remove = async (id: string) => {
    setBusy('mažu');
    try {
      apply(await api.webtexts.remove(id), 'Změna je pryč.');
      setDraft(null);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const toggle = async (plan: WebPlan) => {
    setBusy('ukládám');
    try {
      apply(await api.webtexts.toggle(plan.id, !plan.off));
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  /** Zkrátit ty, které začínají dřív, aby té nové uvolnily místo. */
  const shorten = async () => {
    if (!draft) return;
    setBusy('ukládám');
    try {
      // Zkrátit jde jen to, co je uložené — proto se nová změna nejdřív uloží
      const saved = await api.webtexts.save(draft);
      const mine = saved.plans.find(p => p.from === draft.from && p.to === draft.to && p.name === draft.name);
      const target = draft.id || mine?.id;
      if (!target) throw new Error('Změna se neuložila, není co zkracovat.');
      apply(await api.webtexts.shorten(target, shortenable.map(c => c.id)),
        'Předchozí změny končí těsně před touhle.');
      setDraft(null);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const publish = async () => {
    setBusy('vystavuji');
    try {
      const next = await api.webtexts.publish();
      apply(next, next.error ? undefined : 'Plán je na webu.');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const saveConfig = async () => {
    if (!config) return;
    setBusy('ukládám');
    try {
      const next = await api.webtexts.config({ ...config, ...(key ? { key } : {}) });
      setConfig(next);
      setKey('');
      const full = await api.webtexts.state();
      setState(full);
      toast('Nastavení uložené.');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  /*
   * Překlad doplňuje **jen prázdná** políčka. Přepsat to, co je ručně
   * doladěné, by znamenalo, že se po každém stisknutí musí kontrolovat
   * všechny tři jazyky znovu — a jednou by se na to zapomnělo.
   */
  const via = (v: string) => (v === 'page' || v === 'product'
    ? 'podle e-shopu' : v === 'map' ? 'z naučené mapy' : v === 'domain' ? 'jen doménou — zkontroluj' : 'nenalezeno');

  /**
   * Dohledá slovenskou a anglickou adresu odkazu.
   *
   * `overwrite` — česká adresa se změnila, takže staré cizí adresy patří
   * k jiné stránce a přepíšou se. Jinak se doplní jen prázdné.
   */
  const resolveLinks = async (plan: WebPlan, only: number[] | null, overwrite: boolean):
    Promise<{ plan: WebPlan; found: number; missing: number }> => {
    let found = 0;
    let missing = 0;
    const notes: Record<number, string> = {};
    const items = await Promise.all(plan.links.items.map(async (one, i) => {
      if ((only && !only.includes(i)) || !one.href.cz.trim()) return one;
      if (!overwrite && one.href.sk.trim() && one.href.en.trim()) return one;
      const got = await api.webtexts.href(one.href.cz);
      const sk = overwrite || !one.href.sk.trim() ? got.sk : one.href.sk;
      const en = overwrite || !one.href.en.trim() ? got.en : one.href.en;
      found += Number(!!got.sk) + Number(!!got.en);
      missing += Number(!sk) + Number(!en);
      notes[i] = `SK ${via(got.skVia)} · EN ${via(got.enVia)}`;
      return { ...one, href: { ...one.href, sk, en } };
    }));
    setHrefNotes(n => ({ ...n, ...notes }));
    return { plan: { ...plan, links: { ...plan.links, items } }, found, missing };
  };

  /** Přeloží prázdné texty a dohledá chybějící adresy odkazů. */
  const fillPlan = async (plan: WebPlan): Promise<{ plan: WebPlan; filled: number; hrefs: number }> => {
    const source: string[] = [];
    walkTexts(plan, t => { source.push(t.cz); return t; });
    const done = await api.webtexts.translate(source);
    let i = 0;
    let filled = 0;
    const texts = walkTexts(plan, t => {
      const one = done[i++];
      if (!t.cz || !one) return t;
      const sk = t.sk || one.sk;
      const en = t.en || one.en;
      if (sk !== t.sk || en !== t.en) filled++;
      return { ...t, sk, en };
    });
    const links = await resolveLinks(texts, null, false);
    let hrefs = links.found;
    let hotovo = links.plan;
    const pr = hotovo.promo;
    if (pr?.on && pr.linkHref.cz.trim() && (!pr.linkHref.sk.trim() || !pr.linkHref.en.trim())) {
      const got = await api.webtexts.href(pr.linkHref.cz);
      const sk = pr.linkHref.sk.trim() || got.sk; const en = pr.linkHref.en.trim() || got.en;
      hrefs += Number(!pr.linkHref.sk.trim() && !!got.sk) + Number(!pr.linkHref.en.trim() && !!got.en);
      hotovo = { ...hotovo, promo: { ...pr, linkHref: { ...pr.linkHref, sk, en } } };
    }
    return { plan: hotovo, filled, hrefs };
  };

  const translatePlan = async () => {
    if (!draft) return;
    setBusy('překládám');
    try {
      const out = await fillPlan(draft);
      setDraft(out.plan);
      const zbylo = webGaps(out.plan);
      toast(out.filled || out.hrefs
        ? `Doplněno ${out.filled} textů a ${out.hrefs} adres odkazů ve slovenštině a angličtině.`
          + (zbylo.length ? ` Nedohledáno: ${zbylo.length} — doplň je ručně.` : ' Ulož a vystav, ať to platí.')
        : 'Není co doplnit — všechno je přeložené. Smaž překlad, který chceš přepsat.',
        zbylo.length ? 'error' : undefined);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  /* Česká adresa odkazu se dopsala: rovnou dohledat ostatní trhy */
  const resolveOne = async (index: number, overwrite: boolean) => {
    if (!draft) return;
    try {
      const out = await resolveLinks(draft, [index], overwrite);
      setDraft(d => (d ? { ...d, links: { ...d.links, items: d.links.items.map((x, j) =>
        (j === index ? out.plan.links.items[index] : x)) } } : d));
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  /* Z okna hlídky: doplnit a uložit */
  const fillAndSave = async () => {
    if (!draft) return;
    setHlidka(false);
    setBusy('překládám');
    let out: WebPlan;
    try {
      out = (await fillPlan(draft)).plan;
      setDraft(out);
    } catch (e: any) {
      toast(e.message, 'error');
      setBusy('');
      return;
    }
    setBusy('');
    if (webGaps(out).length) { setHlidka(true); toast('Něco se dohledat nepodařilo — doplň to ručně, nebo ulož i tak.', 'error'); return; }
    await saveNow(out);
  };

  const translateSeason = async () => {
    if (!xmas?.text.cz) { toast('Nejdřív napiš české znění.', 'error'); return; }
    setBusy('překládám');
    try {
      const [one] = await api.webtexts.translate([xmas.text.cz]);
      setXmas(x => (x ? { ...x, text: { ...x.text, sk: x.text.sk || one.sk, en: x.text.en || one.en } } : x));
      toast('Slovenština a angličtina doplněné. Ulož a vystav, ať to platí.');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const saveSeason = async () => {
    if (!xmas) return;
    setBusy('ukládám');
    try {
      const next = await api.webtexts.season(xmas);
      apply(next, next.error ? undefined : 'Garance je uložená a vystavená na web.');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const copyScript = async () => {
    if (!state?.script) return;
    try {
      await navigator.clipboard.writeText(state.script);
      toast('Skript je ve schránce — vlož ho na konec <head> e-shopu.');
    } catch {
      toast('Zkopírovat se to nepovedlo, označ text a zkopíruj ručně.', 'error');
    }
  };

  const set = (patch: Partial<WebPlan>) => setDraft(d => (d ? { ...d, ...patch } : d));

  const product = draft?.product;
  const oneMode = !!(product && hasText(product.one));
  /* Sáhla změna na expedici nebo doručení? Podle toho se chová i horní lišta. */
  const shipChanged = !!(product?.on
    && (hasText(product.ship) || product.shipFrom || product.hideShip || hasText(product.delivery)));

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal wt-modal">
        <div className="modal-head">
          <span className="modal-title"><Icon name="pen" size={15} /> Texty na webu</span>
          <HelpButton topic="webtexts" />
          <div className="wt-head-right">
            <button className={`tab ${tab === 'plan' ? 'active' : ''}`} onClick={() => setTab('plan')}>Plán</button>
            <button className={`tab ${tab === 'xmas' ? 'active' : ''}`} onClick={() => setTab('xmas')}>Vánoce</button>
            <button className={`tab ${tab === 'badges' ? 'active' : ''}`} onClick={() => setTab('badges')}>Dopravci</button>
            <button className={`tab ${tab === 'setup' ? 'active' : ''}`} onClick={() => setTab('setup')}>Napojení</button>
            {/* Ve vlastním okně zavírá rám okna */}
            {!okno && (
              <button className="icon-btn" onClick={onClose} disabled={!!busy}><Icon name="x" size={16} /></button>
            )}
          </div>
        </div>

        <div className="wt-status">
          {state?.error ? (
            <span className="wt-bad"><Icon name="alert" size={13} /> {state.error}</span>
          ) : state?.dirty ? (
            <span className="wt-bad"><Icon name="alert" size={13} /> Změna zatím není na webu.</span>
          ) : state?.publishedAt ? (
            <span className="wt-ok">
              <Icon name="check" size={13} /> Vystaveno {new Date(state.publishedAt).toLocaleString('cs-CZ')}
            </span>
          ) : (
            <span className="desc">Zatím nic nevystaveno — web jede na dynamických textech.</span>
          )}
          <span className="wt-spacer" />
          {busy && <span className="desc">{busy}…</span>}
          <button className="btn ghost" onClick={publish} disabled={!!busy || !state?.config.ready}>
            <Icon name="upload" size={14} /> Vystavit znovu
          </button>
        </div>

        {tab === 'plan' ? (
          <div className="wt-body">
            <aside className="wt-list">
              <button className="btn" onClick={() => { setDraft(blankPlan()); setLang('cz'); }} disabled={!!busy}>
                <Icon name="plus" size={14} /> Nová změna
              </button>
              {plans.length === 0 && (
                <p className="desc" style={{ padding: '10px 2px' }}>
                  Nic naplánovaného. Texty na webu se počítají samy podle dne a hodiny.
                </p>
              )}
              {plans.map(plan => {
                const phase = phaseOf(plan);
                return (
                  <button
                    key={plan.id}
                    className={`wt-row ${phase} ${draft?.id === plan.id ? 'sel' : ''}`}
                    onClick={() => { setDraft(plan); setLang('cz'); }}
                  >
                    <span className="wt-row-top">
                      <b>{plan.name || 'Beze jména'}</b>
                      <em className={`wt-badge ${phase}`}>{PHASES[phase]}</em>
                    </span>
                    <span className="desc">{whenLabel(plan)}</span>
                    <span className="wt-chips">
                      {areasOf(plan).map(a => <em key={a}>{a}</em>)}
                    </span>
                  </button>
                );
              })}
            </aside>

            <div className="wt-edit">
              {!draft ? (
                <div className="empty-state" style={{ padding: '40px 10px' }}>
                  <div className="big">🗓️</div>
                  <p>Vyber změnu vlevo, nebo založ novou.</p>
                  <p className="desc">
                    Co změna nenastaví, počítá web dál sám — podle dne v týdnu, hodiny a svátků.
                  </p>
                </div>
              ) : (
                <>
                  <div className="wt-when">
                    <div className="field">
                      <label>Název</label>
                      <input
                        value={draft.name}
                        placeholder="Dovolená, výpadek dopravce, akce…"
                        onChange={e => set({ name: e.target.value })}
                      />
                    </div>
                    <div className="field">
                      <label>Platí od</label>
                      <input type="datetime-local" value={draft.from}
                        onChange={e => set({ from: e.target.value })} />
                    </div>
                    <div className="field">
                      <label>Platí do</label>
                      <input type="datetime-local" value={draft.to}
                        onChange={e => set({ to: e.target.value })} />
                    </div>
                  </div>
                  <p className="desc">Časy jsou pražské a platí na minutu přesně; konec je včetně své minuty.</p>

                  {clashes.length > 0 && (
                    <div className="wt-clash">
                      <b><Icon name="alert" size={13} /> Překrývá se s jinou změnou</b>
                      <ul>
                        {clashes.map(c => (
                          <li key={c.id}>
                            {c.name} — {whenLabel({ ...blankPlan(), from: c.from, to: c.to })}
                            {c.shortenTo ? '' : ' (začíná později, zkrátit ji nejde)'}
                          </li>
                        ))}
                      </ul>
                      {shortenable.length > 0 && (
                        <button className="btn ghost" onClick={shorten} disabled={!!busy}>
                          <Icon name="clock" size={14} /> Uložit a zkrátit předchozí na {shortenable[0].shortenTo.replace('T', ' ')}
                        </button>
                      )}
                    </div>
                  )}

                  <div className="tabs wt-langs">
                    {LANGS.map(l => (
                      <button key={l.id} className={`tab ${lang === l.id ? 'active' : ''}`} onClick={() => setLang(l.id)}>
                        {l.label} <small>{l.hint}</small>
                      </button>
                    ))}
                    <span className="wt-spacer" />
                    <button className="btn ghost" onClick={translatePlan} disabled={!!busy}>
                      <Icon name="globe" size={14} /> Přeložit do SK a EN
                    </button>
                  </div>
                  <p className="desc">
                    Emoji piš rovnou. Slovo mezi dvěma hvězdičkami — <code>**takhle**</code> — bude na webu tučné.
                    Překlad doplní jen prázdná políčka a k odkazům dohledá adresu téže stránky na slovenském a anglickém webu.
                  </p>

                  <Area
                    title="Box u produktu"
                    hint="Expedice, předpokládané doručení a osobní odběr"
                    on={!!product?.on}
                    onToggle={on => set({ product: { ...draft.product, on } })}
                  >
                    <div className="wt-two">
                      <TextField label="Nadpis boxu" lang={lang} value={draft.product.header}
                        hint="PŘEDPOKLÁDANÝ STAV DORUČENÍ:"
                        onChange={header => set({ product: { ...draft.product, header } })} />
                      <label className="wt-check">
                        <input type="checkbox" checked={draft.product.hideHeader}
                          onChange={e => set({ product: { ...draft.product, hideHeader: e.target.checked } })} />
                        Nadpis neukazovat
                      </label>
                    </div>

                    <TextField label="Řádek pod nadpisem" lang={lang} value={draft.product.above}
                      hint="nepovinné — vloží se nad tři řádky"
                      onChange={above => set({ product: { ...draft.product, above } })} />

                    <TextField
                      label="Místo tří řádků jeden náhradní text" rows={2} lang={lang}
                      value={draft.product.one}
                      hint="Vyplněním se tři řádky níž nahradí tímhle jedním"
                      onChange={one => set({ product: { ...draft.product, one } })}
                    />

                    <fieldset className={`wt-lines ${oneMode ? 'muted' : ''}`}>
                      <legend>
                        {oneMode ? 'Tři řádky (teď je nahrazuje text výš)' : 'Tři řádky boxu'}
                        {' '}— mění se jen hodnota za dvojtečkou, popisek zůstává
                      </legend>
                      <div className="field">
                        <label>Expedujeme od (nepovinné)</label>
                        <input type="date" value={draft.product.shipFrom}
                          onChange={e => set({ product: { ...draft.product, shipFrom: e.target.value } })} />
                        <span className="desc">
                          Datum řídí obojí: doplní se do řádku o expedici a <b>počítá se z něj i odhad
                          doručení</b> (první pracovní den po něm). Bez data se odhad počítá z dneška,
                          takže by box mohl hlásit expedici za deset dní a doručení zítra.
                        </span>
                      </div>

                      <div className="wt-two">
                        <TextField label="Expedice" lang={lang} value={draft.product.ship}
                          hint="prázdné = počítá se podle času a svátků"
                          onChange={ship => set({ product: { ...draft.product, ship } })} />
                        <label className="wt-check">
                          <input type="checkbox" checked={draft.product.hideShip}
                            onChange={e => set({ product: { ...draft.product, hideShip: e.target.checked } })} />
                          Neukazovat
                        </label>
                      </div>
                      <div className="wt-two">
                        <TextField label="Předpokládané doručení" lang={lang} value={draft.product.delivery}
                          hint="prázdné = počítá se podle času a svátků"
                          onChange={delivery => set({ product: { ...draft.product, delivery } })} />
                        <label className="wt-check">
                          <input type="checkbox" checked={draft.product.hideDelivery}
                            onChange={e => set({ product: { ...draft.product, hideDelivery: e.target.checked } })} />
                          Neukazovat
                        </label>
                      </div>
                      <div className="wt-two">
                        <TextField label="Osobní odběr" lang={lang} value={draft.product.pickup}
                          hint="prázdné = původní text, jen když je skladem"
                          onChange={pickup => set({ product: { ...draft.product, pickup } })} />
                        <label className="wt-check">
                          <input type="checkbox" checked={draft.product.hidePickup}
                            onChange={e => set({ product: { ...draft.product, hidePickup: e.target.checked } })} />
                          Neukazovat
                        </label>
                      </div>
                    </fieldset>

                    <TextField label="Řádek pod boxem" lang={lang} value={draft.product.below}
                      hint="nepovinné" onChange={below => set({ product: { ...draft.product, below } })} />

                    {/*
                      * Lišta nad boxem slibuje doručení podle téhož kalendáře.
                      * Kdyby o změněné expedici nevěděla, tvrdila by nad boxem
                      * „Zítra u Vás“ zrovna ve chvíli, kdy box hlásí odeslání
                      * za deset dní — a zákazník vidí obojí naráz.
                      */}
                    {shipChanged && !draft.topbar.on && (
                      <p className="wt-note">
                        <Icon name="alert" size={13} />
                        {draft.product.shipFrom
                          ? ` Horní lišta se přizpůsobí sama: bude hlásit „Odesíláme `
                            + `${dayLabel(draft.product.shipFrom)}“, dokud jí nedáš vlastní text.`
                          : ' Horní lišta přestane slibovat konkrétní den — dokud jí nedáš vlastní text, '
                            + 'napíše „Objednávku připravíme co nejdříve“.'}
                      </p>
                    )}
                  </Area>

                  <Area
                    title="Horní lišta s doručením"
                    hint="Jeden text přes celou šířku hlavičky"
                    on={draft.topbar.on}
                    onToggle={on => set({ topbar: { ...draft.topbar, on } })}
                  >
                    <TextField label="Náhradní text" rows={2} lang={lang} value={draft.topbar.text}
                      hint="✨ Do 6. 1. máme dovolenou • Objednávky odesíláme hned poté"
                      onChange={text => set({ topbar: { ...draft.topbar, text } })} />
                  </Area>

                  <Area
                    title="Lišta s odkazy"
                    hint="Střídající se odkazy pod hlavičkou"
                    on={draft.links.on}
                    onToggle={on => set({ links: { ...draft.links, on } })}
                  >
                    <div className="field">
                      <label>Co s původními odkazy</label>
                      <select
                        value={draft.links.mode}
                        onChange={e => set({ links: { ...draft.links, mode: e.target.value as any } })}
                      >
                        <option value="add">Nechat a přidat k nim nové</option>
                        <option value="replace">Nahradit je novými</option>
                        <option value="off">Lištu vůbec neukazovat</option>
                      </select>
                    </div>

                    {draft.links.mode !== 'off' && (
                      <>
                        {draft.links.items.map((item, i) => (
                          <div className="wt-link" key={i}>
                            <TextField label={`Text ${i + 1}`} lang={lang} value={item.text}
                              onChange={text => set({
                                links: {
                                  ...draft.links,
                                  items: draft.links.items.map((x, j) => (j === i ? { ...x, text } : x))
                                }
                              })} />
                            <HrefField lang={lang} value={item.href} note={hrefNotes[i] ?? ''}
                              onResolve={changed => void resolveOne(i, changed)}
                              onChange={href => set({
                                links: {
                                  ...draft.links,
                                  items: draft.links.items.map((x, j) => (j === i ? { ...x, href } : x))
                                }
                              })} />
                            <label className="wt-check">
                              <input type="checkbox" checked={item.blank}
                                onChange={e => set({
                                  links: {
                                    ...draft.links,
                                    items: draft.links.items.map((x, j) =>
                                      (j === i ? { ...x, blank: e.target.checked } : x))
                                  }
                                })} />
                              Nová záložka
                            </label>
                            <button className="icon-btn" title="Odebrat odkaz"
                              onClick={() => set({
                                links: { ...draft.links, items: draft.links.items.filter((_, j) => j !== i) }
                              })}>
                              <Icon name="trash" size={15} />
                            </button>
                          </div>
                        ))}
                        <button
                          className="btn ghost"
                          disabled={draft.links.items.length >= 8}
                          onClick={() => set({
                            links: {
                              ...draft.links,
                              items: [...draft.links.items,
                                { text: emptyText(), href: emptyText(), blank: false } as WebLink]
                            }
                          })}
                        >
                          <Icon name="plus" size={14} /> Přidat odkaz
                        </button>
                      </>
                    )}
                  </Area>

                  <Area
                    title="Bublina u tlačítka objednávky"
                    hint="Ukáže se při najetí myší; na dotyku se napíše pod tlačítko"
                    on={draft.button.on}
                    onToggle={on => set({ button: { ...draft.button, on } })}
                  >
                    <TextField label="Text bubliny" rows={2} lang={lang} value={draft.button.text}
                      hint="Odesíláme do 24 hodin, doprava zdarma nad 1 500 Kč"
                      onChange={text => set({ button: { ...draft.button, text } })} />
                  </Area>

                  <PromoArea promo={draft.promo ?? blankPromo()} lang={lang} konecMs={draft.to}
                    onChange={promo => set({ promo })} />

                  {/* Upozornění v liště, která se ukládá — ne až po uložení */}
                  {webGaps(draft).length > 0 && (
                    <button className="bn-langwarn" onClick={() => setHlidka(true)}>
                      <Icon name="alert" size={15} />
                      <span>
                        <b>Nepřeloženo nebo bez adresy: {webGaps(draft).length}×</b>
                        {' '}— slovenský a anglický web by ukázal češtinu nebo poslal na český web.
                      </span>
                      <span className="bn-langwarn-go">Ukázat</span>
                    </button>
                  )}
                  <div className="wt-foot">
                    {draft.id && (
                      <>
                        <button className="btn ghost danger" onClick={() => remove(draft.id)} disabled={!!busy}>
                          <Icon name="trash" size={14} /> Smazat
                        </button>
                        <button className="btn ghost" onClick={() => toggle(draft)} disabled={!!busy}>
                          <Icon name={draft.off ? 'check' : 'ban'} size={14} />
                          {draft.off ? ' Zapnout' : ' Vypnout'}
                        </button>
                        {/*
                          Patrik (30. 11.): „možnost duplikovat kampaně". Kopie se otevře
                          jako nová, ještě neuložená změna — stejné texty, oblasti
                          i odkazy; zbývá jen nastavit termín a uložit.
                        */}
                        <button className="btn ghost" disabled={!!busy} data-tip="Nová změna se stejnými texty — nastav jen termín"
                          onClick={() => {
                            const kopie: WebPlan = JSON.parse(JSON.stringify(draft));
                            setDraft({ ...kopie, id: '', off: false, name: `${draft.name || 'Beze jména'} (kopie)` });
                            setLang('cz');
                            toast('Kopie je otevřená jako nová změna — nastav termín a ulož.', 'info');
                          }}>
                          <Icon name="copy" size={14} /> Duplikovat
                        </button>
                      </>
                    )}
                    <span className="wt-spacer" />
                    <button className="btn ghost" onClick={() => setDraft(null)} disabled={!!busy}>Zavřít</button>
                    <button className="btn primary" onClick={save} disabled={!!busy}>
                      <Icon name="save" size={14} /> Uložit a vystavit
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        ) : tab === 'badges' ? (
          <BadgesTab state={state} busy={busy} setBusy={setBusy} onState={apply} />
        ) : tab === 'xmas' ? (
          <div className="modal-body wt-setup">
            {/*
              * Garance není naplánovaná změna: platí každý rok ve stejném
              * období a mění se u ní nanejvýš datum a znění. Kdyby se dělala
              * jako změna v plánu, muselo by se na ni každý listopad myslet
              * znovu — a rok, kdy se zapomene, by e-shop mlčel zrovna
              * v prosinci.
              */}
            <p className="desc">
              Věta, která se v období před Vánoci ukazuje nad boxem u produktu i v horní liště.
              Platí každý rok ve stejném období, takže se nemusí pokaždé zakládat znovu — mění se
              u ní nanejvýš datum a znění.
            </p>

            <label className="wt-check">
              <input type="checkbox" checked={!!xmas?.on}
                onChange={e => setXmas(x => (x ? { ...x, on: e.target.checked } : x))} />
              Garanci ukazovat
            </label>

            {xmas?.on && (
              <>
                <div className="wt-season">
                  <div className="field">
                    <label>Od (den a měsíc)</label>
                    <div className="wt-daymonth">
                      <input type="number" min={1} max={31} value={xmas.fromDay}
                        onChange={e => setXmas(x => (x ? { ...x, fromDay: Number(e.target.value) } : x))} />
                      <span>.</span>
                      <input type="number" min={1} max={12} value={xmas.fromMonth}
                        onChange={e => setXmas(x => (x ? { ...x, fromMonth: Number(e.target.value) } : x))} />
                      <span>.</span>
                    </div>
                  </div>
                  <div className="field">
                    <label>Do (den a měsíc)</label>
                    <div className="wt-daymonth">
                      <input type="number" min={1} max={31} value={xmas.toDay}
                        onChange={e => setXmas(x => (x ? { ...x, toDay: Number(e.target.value) } : x))} />
                      <span>.</span>
                      <input type="number" min={1} max={12} value={xmas.toMonth}
                        onChange={e => setXmas(x => (x ? { ...x, toMonth: Number(e.target.value) } : x))} />
                      <span>.</span>
                    </div>
                  </div>
                </div>

                <div className="tabs wt-langs">
                  {LANGS.map(l => (
                    <button key={l.id} className={`tab ${lang === l.id ? 'active' : ''}`}
                      onClick={() => setLang(l.id)}>
                      {l.label} <small>{l.hint}</small>
                    </button>
                  ))}
                  <span className="wt-spacer" />
                  <button className="btn ghost" onClick={translateSeason} disabled={!!busy}>
                    <Icon name="globe" size={14} /> Přeložit do SK a EN
                  </button>
                </div>

                <TextField
                  label="Znění garance" rows={2} lang={lang} value={xmas.text}
                  hint="🎄 Garance doručení do Vánoc při objednání do 18.12."
                  onChange={text => setXmas(x => (x ? { ...x, text } : x))}
                />
                <span className="desc">
                  Prázdné = vestavěné znění. Pozor na datum uvnitř věty — když se posune období,
                  je potřeba přepsat i text, ten se sám nepočítá. Emoji a <code>**tučně**</code> fungují.
                </span>
              </>
            )}

            <div className="wt-foot">
              <span className="wt-spacer" />
              <button className="btn primary" onClick={saveSeason} disabled={!!busy || !xmas}>
                <Icon name="save" size={14} /> Uložit a vystavit
              </button>
            </div>
          </div>
        ) : (
          <div className="modal-body wt-setup">
            <p className="desc">
              Plán se vystavuje jako jeden veřejný soubor do úložiště Supabase. Web z něj čte přes CDN,
              takže se tím nebudí databáze a stránka se nezdrží — skript nejdřív vykreslí dynamický text
              a plán dotáhne až potom. Kbelík si aplikace v případě potřeby založí sama.
            </p>

            <div className="field">
              <label>Adresa projektu Supabase</label>
              <input
                value={config?.url ?? ''}
                placeholder="https://xxxx.supabase.co (prázdné = projekt chatu)"
                onChange={e => setConfig(c => (c ? { ...c, url: e.target.value } : c))}
              />
            </div>
            <div className="field">
              <label>Servisní klíč (service_role)</label>
              <input
                type="password"
                value={key}
                placeholder={config?.hasKey ? 'uložený — nech prázdné, pokud se nemění' : 'z Supabase → Project settings → API'}
                onChange={e => setKey(e.target.value)}
              />
              <span className="desc">
                Zapisuje se jím do úložiště. Zůstává zašifrovaný v tomhle počítači, na web se neposílá
                — tam jde jen hotový soubor s plánem.
              </span>
            </div>
            <div className="field-grid">
              <div className="field">
                <label>Kbelík</label>
                <input value={config?.bucket ?? ''}
                  onChange={e => setConfig(c => (c ? { ...c, bucket: e.target.value } : c))} />
              </div>
              <div className="field">
                <label>Soubor</label>
                <input value={config?.path ?? ''}
                  onChange={e => setConfig(c => (c ? { ...c, path: e.target.value } : c))} />
              </div>
            </div>
            <div className="field">
              <label>Jak dlouho prohlížeči stačí uložená kopie (sekundy)</label>
              <input type="number" min={5} max={3600} value={config?.ttl ?? 300}
                onChange={e => setConfig(c => (c ? { ...c, ttl: Number(e.target.value) } : c))} />
              <span className="desc">
                Netýká se začátku a konce změn — ty si prohlížeč spočítá i z hodinu staré kopie.
                Určuje jen, za jak dlouho se na webu projeví nově naplánovaná změna.
                Na zkoušení jde dát i 5 vteřin; pro provoz patří 300 a víc, jinak si prohlížeč
                sahá pro plán po každé druhé stránce.
              </span>
            </div>
            <div className="field">
              <label>Odkud to čte web</label>
              <input value={config?.publicUrl ?? ''} readOnly />
            </div>

            <div className="field">
              <label>Skript na konec &lt;head&gt; e-shopu</label>
              <textarea className="wt-script" rows={8} readOnly value={state?.script ?? ''} />
              <span className="desc">
                Nahrazuje všechny čtyři dosavadní skripty najednou. Adresa plánu je v něm už doplněná,
                takže po změně úložiště je potřeba ho zkopírovat znovu.
              </span>
            </div>

            <div className="wt-foot">
              <button className="btn ghost" onClick={copyScript} disabled={!state?.script}>
                <Icon name="copy" size={14} /> Zkopírovat skript
              </button>
              <span className="wt-spacer" />
              <button className="btn primary" onClick={saveConfig} disabled={!!busy}>
                <Icon name="save" size={14} /> Uložit napojení
              </button>
            </div>
          </div>
        )}
        {hlidka && draft && (
          <div className="bn-guard" role="alertdialog" aria-labelledby="wt-guard-title">
            <div className="bn-guard-box">
              <div className="bn-guard-head">
                <Icon name="alert" size={22} />
                <h3 id="wt-guard-title">Změna není celá přeložená</h3>
              </div>
              <p>
                Změna jde rovnou na web. Slovenský a anglický web by tady ukázal <b>češtinu</b>,
                a odkaz bez adresy pro daný trh by vedl <b>na český web</b>.
              </p>
              <ul className="bn-guard-list">
                {webGaps(draft).map((one, i) => (
                  <li key={i}>
                    <b>{one.where} — {one.what}</b>
                    <span>{one.kind === 'href' ? 'chybí adresa' : 'chybí překlad'}: {one.langs.map(l => l.toUpperCase()).join(' a ')}</span>
                  </li>
                ))}
              </ul>
              <div className="bn-guard-btns">
                <button className="btn primary" onClick={() => void fillAndSave()} disabled={!!busy}>
                  <Icon name="globe" size={14} /> Doplnit a uložit
                </button>
                <button className="btn ghost" onClick={() => void saveNow(draft)} disabled={!!busy}>Uložit bez toho</button>
                <span className="wt-spacer" />
                <button className="btn ghost" onClick={() => setHlidka(false)}>Zpět k úpravám</button>
              </div>
              <p className="desc">
                „Doplnit" přeloží jen prázdné texty a dohledá chybějící adresy — co je vyplněné ručně, nechá být.
              </p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
