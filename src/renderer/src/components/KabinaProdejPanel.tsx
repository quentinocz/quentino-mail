import { useCallback, useEffect, useState } from 'react';
import type { KabinaKrok, KabinaProdej, KabinaProdejStav, KabinaTexty, KabinaTrh } from '@shared/zkusebna';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';

/**
 * Prodej z kabiny — záložka ve Zkušebně.
 *
 * Patrik (5. 12.): „nabídka kupónů, když člověk vloží na model a koupí
 * ještě něco dalšího … možnost si vzhledy poslat mailem … aplikace bude
 * sbírat adresy a posílat připomenutí … možnost toto vše detailně nastavit
 * v aplikaci, slevové kódy bych vytvořil v Upgates a vložil do aplikace".
 *
 * Nahoře je, jak to vydělává (bez čísel se nedá rozhodnout, jestli sleva
 * stojí za to), pod tím nastavení v pořadí, v jakém ho zákazník potká:
 * sleva od hodnoty nákupu a doprava zdarma v kabině, pak e-mail a připomínky.
 * Texty jsou ve třech jazycích — přepínač platí pro všechna pole najednou.
 */

/** Kód pro každý jazyk — starší nastavení mělo jeden řetězec pro všechny. */
const kodyTrhu = (v: KabinaTexty | string | undefined): KabinaTexty =>
  typeof v === 'string' || !v ? { cz: v ?? '', sk: v ?? '', en: v ?? '' } as KabinaTexty : { cz: v.cz ?? '', sk: v.sk ?? '', en: v.en ?? '' };
const PRIKLAD_SLEVY: KabinaTexty = { cz: 'slevu 10 %', sk: 'zľavu 10 %', en: '10% off' };
const pocetKodu = (zasoba: string) => zasoba.split(/[\s,;]+/).filter(Boolean).length;

const TRHY: { id: KabinaTrh; nazev: string; mena: string }[] = [
  { id: 'cz', nazev: 'CZ', mena: 'Kč' },
  { id: 'sk', nazev: 'SK', mena: '€' },
  { id: 'en', nazev: 'EN', mena: '€' }
];

const prazdne = (): KabinaTexty => ({ cz: '', sk: '', en: '' });

function stavKroku(krok: number, pocetKroku: number): string {
  if (krok === 0) return 'čeká na odeslání';
  if (krok === -1) return 'neodešlo';
  if (krok === -2) return 'zablokováno (moc e-mailů)';
  if (krok === 1) return 'vzhled odeslán';
  return `připomínka ${Math.min(krok - 1, pocetKroku)}`;
}

export default function KabinaProdejPanel() {
  const toast = useToast();
  const [stav, setStav] = useState<KabinaProdejStav | null>(null);
  const [n, setN] = useState<KabinaProdej | null>(null);
  const [zmeneno, setZmeneno] = useState(false);
  const [jazyk, setJazyk] = useState<KabinaTrh>('cz');
  const [pracuje, setPracuje] = useState('');
  const [testKomu, setTestKomu] = useState('');
  const [testKrok, setTestKrok] = useState(0);
  const [ukazSql, setUkazSql] = useState(false);

  const nacti = useCallback(async () => {
    try {
      const s = await api.zk.prodej();
      setStav(s);
      setN(s.nastaveni);
      setZmeneno(false);
    } catch (e: any) { toast(e.message, 'error'); }
  }, [toast]);

  useEffect(() => { void nacti(); }, [nacti]);

  if (!stav || !n) return <div className="modal-body zk-nastaveni"><p className="desc"><span className="spin" /> Načítám…</p></div>;

  const zmen = (co: Partial<KabinaProdej>) => { setN({ ...n, ...co }); setZmeneno(true); };
  const zmenEmail = (co: Partial<KabinaProdej['email']>) => zmen({ email: { ...n.email, ...co } });
  const zmenKrok = (i: number, co: Partial<KabinaKrok>) =>
    zmenEmail({ kroky: n.email.kroky.map((k, j) => j === i ? { ...k, ...co } : k) });
  const textPole = (hodnota: KabinaTexty, nastav: (t: KabinaTexty) => void, placeholder = '', radku = 0) => radku
    ? <textarea rows={radku} value={hodnota[jazyk]} placeholder={placeholder}
      onChange={e => nastav({ ...hodnota, [jazyk]: e.target.value })} />
    : <input value={hodnota[jazyk]} placeholder={placeholder}
      onChange={e => nastav({ ...hodnota, [jazyk]: e.target.value })} />;

  const uloz = async (aVystavit = false) => {
    setPracuje(aVystavit ? 'Ukládám a vystavuji…' : 'Ukládám…');
    try {
      const ulozene = await api.zk.prodejUloz(n);
      setN(ulozene);
      setZmeneno(false);
      if (aVystavit) {
        const r = await api.zk.vystav();
        toast(`Uloženo a vystaveno (${r.nahranych} souborů) — na e-shopu to platí do pár minut.`);
      } else {
        toast('Uloženo. Na e-shop se změna dostane po „Vystavit".');
      }
    } catch (e: any) { toast(e.message, 'error'); }
    setPracuje('');
  };

  const s = stav.souhrn;
  const konverze = s.vzhledu ? Math.round((s.nakoupilo / s.vzhledu) * 100) : 0;
  const pripraveno = stav.supabase.url && stav.supabase.anon && stav.supabase.tajny && stav.maResend && n.email.odesilatel;

  return (
    <div className="modal-body zk-nastaveni zk-prodej">
      <div className="zk-prodej-lista">
        <div className="seg" role="tablist" aria-label="Jazyk textů">
          {TRHY.map(t => (
            <button key={t.id} className={jazyk === t.id ? 'on' : ''} onClick={() => setJazyk(t.id)}>{t.nazev}</button>
          ))}
        </div>
        <span className="desc">Texty se upravují v jazyce, který je tu vybraný.</span>
        <div className="zk-akce">
          {pracuje && <span className="desc"><span className="spin" /> {pracuje}</span>}
          <button className="btn ghost" disabled={!!pracuje || !zmeneno} onClick={() => void uloz(false)}>Uložit</button>
          <button className="btn primary" disabled={!!pracuje} onClick={() => void uloz(true)}>
            <Icon name="upload" size={13} /> Uložit a vystavit
          </button>
        </div>
      </div>

      <section>
        <h3>Jak to vydělává</h3>
        <div className="zk-prodej-cisla">
          <div><b>{s.vzhledu}</b><span>vzhledů posláno e-mailem</span></div>
          <div><b>{s.souhlas}</b><span>chce připomínky</span></div>
          <div><b>{s.pripominek}</b><span>připomínek odesláno</span></div>
          <div><b>{s.nakoupilo}</b><span>nakoupilo ({konverze} %)</span></div>
          <div>
            <b>{Object.entries(s.trzba).map(([m, c]) => `${Math.round(c).toLocaleString('cs-CZ')} ${m}`).join(' + ') || '0'}</b>
            <span>tržba po e-mailu</span>
          </div>
          <div><b>{s.odhlaseno}</b><span>odhlášeno</span></div>
        </div>
        <div className="zk-akce" style={{ marginLeft: 0 }}>
          <button className="btn ghost" disabled={!!pracuje} onClick={async () => {
            setPracuje('Zpracovávám…');
            try {
              const r = await api.zk.prodejZpracuj();
              setStav(r.stav);
              toast(r.chyba ? r.chyba : `Hotovo — odesláno ${r.odeslano}.`, r.chyba ? 'error' : 'info');
            } catch (e: any) { toast(e.message, 'error'); }
            setPracuje('');
          }}><Icon name="refresh" size={13} /> Zpracovat teď</button>
          <span className="desc">
            {stav.beh.kdy ? `Naposledy ${new Date(stav.beh.kdy).toLocaleString('cs-CZ')}` : 'Ještě neběželo'}
            {stav.beh.chyba ? ` — ${stav.beh.chyba}` : ''}
            {' · '}aplikace se dívá každé dvě minuty, když běží
          </span>
        </div>
      </section>

      <section>
        <h3>Sleva od hodnoty nákupu</h3>
        <p className="desc">
          Kabina hlídá hodnotu vzhledu a podle nastavení ukáže, kolik chybí ke slevě — s proužkem a návrhem
          konkrétního doplňku, který do hranice chybí (třeba kapesníček ve stejné látce). Dosaženou slevu ukáže
          vždycky, i po vložení do košíku. Kód je nepovinný a pro každý jazyk může být jiný (kupón v Upgates
          bývá vázaný na měnu): když je sleva v Upgates nastavená jako automatická sleva od hodnoty objednávky,
          nechte kód prázdný a kabina napíše „sleva se v košíku odečte sama". Kód založte v Upgates
          (Marketing → Slevové kupóny) <b>s podmínkou na hodnotu objednávky</b>.
        </p>
        <div className="zk-prodej-stupne">
          {n.stupne.map((st0, i) => {
            /* Starší uložené nastavení nemusí mít částky (stupně „od N kusů") */
            const st = { ...st0, od: st0.od ?? { cz: 0, sk: 0, en: 0 }, kod: kodyTrhu(st0.kod) };
            const nastavStupen = (co: Partial<typeof st>) => zmen({ stupne: n.stupne.map((x, j) => j === i ? { ...x, ...co } : x) });
            return (
              <div key={i} className="zk-prodej-stupen">
                {/* Patrik (20. 12.): kód i text slevy může být pro každý jazyk jiný — všechny jazyky vedle sebe */}
                <div className="zk-prodej-jazyky">
                  <b className="zk-prodej-radek">Stupeň {i + 1}</b>
                  {TRHY.map(t => <span key={t.id} className="zk-prodej-jazyk">{t.nazev}</span>)}
                  <button className="icon-btn" data-tip="Odebrat stupeň" onClick={() => zmen({ stupne: n.stupne.filter((_, j) => j !== i) })}>
                    <Icon name="trash" size={13} />
                  </button>
                  <span className="zk-prodej-radek">Od hodnoty nákupu</span>
                  {TRHY.map(t => (
                    <label key={t.id} className="zk-prodej-od" data-tip={`Hranice pro ${t.nazev} (${t.mena}); 0 = na tomto trhu ne`}>
                      <input type="number" min={0} value={st.od[t.id] || ''} placeholder="0"
                        onChange={e => nastavStupen({ od: { ...st.od, [t.id]: Math.max(0, Number(e.target.value) || 0) }, kusu: 0 })} />
                      <span>{t.mena}</span>
                    </label>
                  ))}
                  <span />
                  <span className="zk-prodej-radek">Co zákazník dostane</span>
                  {TRHY.map(t => (
                    <input key={t.id} className="zk-prodej-sleva" value={st.sleva[t.id]} placeholder={PRIKLAD_SLEVY[t.id]}
                      onChange={e => nastavStupen({ sleva: { ...st.sleva, [t.id]: e.target.value } })} />
                  ))}
                  <span />
                  <span className="zk-prodej-radek" data-tip="Prázdný = sleva se v košíku odečte sama (automatická sleva v Upgates)">Kód <small>nepovinný</small></span>
                  {TRHY.map(t => (
                    <input key={t.id} className="zk-prodej-kod" value={st.kod[t.id]} placeholder="bez kódu"
                      onChange={e => nastavStupen({ kod: { ...st.kod, [t.id]: e.target.value } })} />
                  ))}
                  <span />
                </div>
                {st.kusu > 0 && !(st.od.cz || st.od.sk || st.od.en) && (
                  <span className="desc zk-prodej-varovani">Starší stupeň „od {st.kusu} kusů" — zadejte částku, platí pak hodnota nákupu.</span>
                )}
              </div>
            );
          })}
          <button className="btn ghost" disabled={n.stupne.length >= 6} onClick={() => {
            const posledni = n.stupne[n.stupne.length - 1];
            zmen({
              stupne: [...n.stupne, {
                od: posledni ? { cz: posledni.od.cz + 1000, sk: posledni.od.sk + 40, en: posledni.od.en + 40 } : { cz: 2000, sk: 80, en: 80 },
                kusu: 0, sleva: prazdne(), kod: prazdne()
              }]
            });
          }}>＋ Přidat stupeň</button>
        </div>
        <div className="zk-prodej-kdy">
          <label>
            <span>Kdy o slevě mluvit</span>
            <select value={n.ukazatSlevu} onChange={e => zmen({ ukazatSlevu: e.target.value as KabinaProdej['ukazatSlevu'] })}>
              <option value="blizko">až když chybí málo, a při odchodu (doporučeno)</option>
              <option value="odchod">jen když zákazník odchází s nevloženým vzhledem</option>
              <option value="vzdy">pořád, hned od prvního doplňku</option>
            </select>
          </label>
          {n.ukazatSlevu === 'blizko' && (
            <label>
              <span>„Chybí málo" = nejvýš</span>
              <input type="number" min={5} max={90} value={n.blizko}
                onChange={e => zmen({ blizko: Math.max(5, Math.min(90, Number(e.target.value) || 30)) })} />
              <span>% z hranice</span>
            </label>
          )}
        </div>
        <p className="desc">
          Proč ne hned: sleva ukázaná od prvního kliknutí učí čekat na slevu a bere marži i těm, kdo by koupili
          tak jako tak. Kdo je kousek od hranice, doplněk přidá rád (efekt blízkého cíle) — a kdo odchází,
          dostane jednou za návštěvu důvod zůstat. Do té doby kabina ukazuje jen dopravu zdarma.
        </p>
      </section>

      <section>
        <h3>Doprava zdarma</h3>
        <p className="desc">
          Když je zadaná částka, kabina ukáže „Do dopravy zdarma zbývá 210 Kč" s návrhem doplňku, který
          to doplní. Má přednost před slevou, dokud sleva „nechybí málo". Nechte 0, pokud dopravu zdarma nemáte.
        </p>
        <div className="zk-kontakt">
          {TRHY.map(t => (
            <label key={t.id} className="zk-prodej-doprava">
              <span>{t.nazev}</span>
              <input type="number" min={0} value={n.doprava[t.id]}
                onChange={e => zmen({ doprava: { ...n.doprava, [t.id]: Number(e.target.value) || 0 } })} />
              <span>{t.mena}</span>
            </label>
          ))}
        </div>
      </section>

      <section>
        <h3>Vzhled e-mailem a připomínky</h3>
        <p className="desc">
          V kabině přibude „Poslat si vzhled e-mailem" a při zavírání kabiny s vybranými doplňky jednou za
          návštěvu nabídka „Uložit si vzhled na později?". E-mail má obrázek modelu, doplňky s cenami a odkaz,
          který vzhled otevře a vloží do košíku. Připomínky dostane jen ten, kdo zaškrtl souhlas — a jen
          dokud nenakoupil (pozná se podle e-mailu v objednávkách) a neodhlásil se.
        </p>
        <label className="zk-zaskrt">
          <input type="checkbox" checked={n.email.zapnuto} onChange={e => zmenEmail({ zapnuto: e.target.checked })} />
          zapnout vzhled e-mailem
        </label>
        {n.email.zapnuto && !pripraveno && (
          <p className="zk-prodej-chybi">
            Ještě chybí: {[
              !stav.maResend && 'klíč k Resendu',
              !n.email.odesilatel && 'odesílatel',
              !stav.supabase.url && 'adresa Supabase',
              !stav.supabase.anon && 'veřejný (anon) klíč Supabase',
              !stav.supabase.tajny && 'tajný klíč Supabase'
            ].filter(Boolean).join(', ')}.
          </p>
        )}

        <div className="zk-prodej-mrizka">
          <label>
            <span>Klíč k Resendu</span>
            <input type="password" placeholder={stav.maResend ? 'Klíč je uložený' : 're_…'} onBlur={async e => {
              if (!e.target.value) return;
              const v = e.target.value; e.target.value = '';
              try { setStav(await api.zk.prodejResend(v)); toast('Klíč uložen.'); } catch (er: any) { toast(er.message, 'error'); }
            }} />
          </label>
          <label>
            <span>Odesílatel</span>
            <input value={n.email.odesilatel} placeholder="Quentino <kabina@quentino.cz>"
              onChange={e => zmenEmail({ odesilatel: e.target.value })} />
          </label>
          <label>
            <span>Odpovědi na</span>
            <input value={n.email.odpovedet} placeholder="info@quentino.cz" onChange={e => zmenEmail({ odpovedet: e.target.value })} />
          </label>
          <label>
            <span>Připomínky mezi</span>
            <div className="zk-prodej-hodiny">
              <input type="number" min={0} max={23} value={n.email.od} onChange={e => zmenEmail({ od: Number(e.target.value) || 0 })} />
              <span>a</span>
              <input type="number" min={1} max={24} value={n.email.do} onChange={e => zmenEmail({ do: Number(e.target.value) || 20 })} />
              <span>h</span>
            </div>
          </label>
          <label>
            <span>Nejvýš e-mailů za hodinu</span>
            <input type="number" min={1} max={1000} value={n.email.zaHodinu} onChange={e => zmenEmail({ zaHodinu: Number(e.target.value) || 60 })} />
          </label>
        </div>
        <p className="desc">
          Doménu odesílatele je potřeba jednou ověřit v Resendu (Domains). Strop za hodinu chrání před tím,
          aby někdo formulář v kabině zneužil k rozesílání; na jednu adresu odejde nejvýš 5 vzhledů za den.
        </p>

        <h4>Supabase (kam kabina adresy zapisuje)</h4>
        <p className="desc">
          Tentýž projekt jako měření zdroje objednávek. Veřejný klíč smí do tabulky jen vkládat, číst ji
          umí jen aplikace s tajným klíčem. {stav.supabase.url ? <>Projekt: <code>{stav.supabase.url}</code>.</> : null}
        </p>
        <div className="zk-prodej-mrizka">
          {!stav.supabase.url && (
            <label><span>Adresa projektu</span>
              <input placeholder="https://xxxx.supabase.co" onBlur={async e => {
                if (!e.target.value) return;
                try { setStav(await api.zk.prodejSupabase({ url: e.target.value })); } catch (er: any) { toast(er.message, 'error'); }
              }} /></label>
          )}
          <label><span>Veřejný (anon) klíč</span>
            <input type="password" placeholder={stav.supabase.anon ? 'Uložený' : 'eyJ…'} onBlur={async e => {
              if (!e.target.value) return;
              const v = e.target.value; e.target.value = '';
              try { setStav(await api.zk.prodejSupabase({ anonKey: v })); toast('Uloženo.'); } catch (er: any) { toast(er.message, 'error'); }
            }} /></label>
          {!stav.supabase.tajny && (
            <label><span>Tajný (service_role) klíč</span>
              <input type="password" placeholder="eyJ…" onBlur={async e => {
                if (!e.target.value) return;
                const v = e.target.value; e.target.value = '';
                try { setStav(await api.zk.prodejSupabase({ tajny: v })); toast('Uloženo.'); } catch (er: any) { toast(er.message, 'error'); }
              }} /></label>
          )}
        </div>
        <div className="zk-akce" style={{ marginLeft: 0 }}>
          <button className="btn ghost" onClick={async () => {
            await navigator.clipboard.writeText(stav.sql);
            toast('SQL je ve schránce — v Supabase otevři SQL Editor, vlož a spusť (jednou).');
          }}><Icon name="copy" size={13} /> Zkopírovat SQL tabulek</button>
          <button className="btn ghost" onClick={() => setUkazSql(!ukazSql)}>{ukazSql ? 'Skrýt SQL' : 'Ukázat SQL'}</button>
        </div>
        {ukazSql && <textarea className="zk-zavadec" readOnly rows={10} value={stav.sql} />}

        <h4>Souhlas v kabině</h4>
        <p className="desc">
          Takhle to zákazník uvidí ve formuláři „Poslat si vzhled e-mailem" (jazyk podle přepínače nahoře):
        </p>
        <div className="zk-prodej-souhlas-nahled" aria-label="Náhled souhlasu">
          <span className="zk-prodej-zaskrtavatko" />
          <span>
            {n.email.souhlas[jazyk] || 'Souhlasím se zasíláním e-mailů'}
            {n.email.podminky[jazyk] && <> (<u>{n.email.podminkyText[jazyk] || 'podmínky'}</u>)</>}
            {n.email.pobidka[jazyk] && <b className="zk-prodej-souhlas-sleva">{n.email.pobidka[jazyk]}</b>}
            {n.email.souhlasPovinny && <em className="zk-prodej-souhlas-chyba">{n.email.souhlasChyba[jazyk]}</em>}
          </span>
        </div>
        <label className="zk-zaskrt">
          <input type="checkbox" checked={n.email.souhlasPovinny} onChange={e => zmenEmail({ souhlasPovinny: e.target.checked })} />
          souhlas je povinný — bez zaškrtnutí vzhled poslat nejde (pak dostane připomínky každý, kdo si vzhled pošle)
        </label>
        <div className="zk-prodej-mrizka zk-prodej-siroke">
          <label><span>Text souhlasu</span>
            {textPole(n.email.souhlas, t => zmenEmail({ souhlas: t }), 'Souhlasím se zasíláním e-mailů')}</label>
          <label><span>Věta o slevě pod souhlasem (nepovinná, zeleně)</span>
            {textPole(n.email.pobidka, t => zmenEmail({ pobidka: t }), 'Pošleme vám k němu i slevu.')}</label>
          <label><span>Odkaz na podmínky</span>
            {textPole(n.email.podminky, t => zmenEmail({ podminky: t }), 'https://www.quentino.cz/zpracovani-osobnich-udaju')}</label>
          <label><span>Text odkazu</span>
            {textPole(n.email.podminkyText, t => zmenEmail({ podminkyText: t }), 'podmínky')}</label>
          {n.email.souhlasPovinny && (
            <label><span>Hláška, když souhlas chybí</span>
              {textPole(n.email.souhlasChyba, t => zmenEmail({ souhlasChyba: t }), 'Pro zaslání vzhledu potřebujeme váš souhlas.')}</label>
          )}
        </div>
        <p className="desc">
          Bez odkazu na podmínky se odkaz neukáže. Zaškrtávátko je vždycky nezaškrtnuté. Nepovinný souhlas:
          bez zaškrtnutí odejde jen e-mail se vzhledem, připomínky dostane jen ten, kdo zaškrtl. Povinný souhlas:
          bez zaškrtnutí formulář vzhled nepošle — počítejte s tím, že část lidí pak e-mail nezadá vůbec, a
          podmínění služby marketingovým souhlasem si ověřte s tím, kdo vám dělá GDPR. Větu o slevě pište, jen
          když připomínka se slevou opravdu odejde.
        </p>

        <h4>E-mail se vzhledem (odchází hned)</h4>
        <div className="zk-prodej-mrizka zk-prodej-siroke">
          <label><span>Předmět</span>{textPole(n.email.uvod.predmet, t => zmenEmail({ uvod: { ...n.email.uvod, predmet: t } }))}</label>
          <label><span>Text</span>{textPole(n.email.uvod.text, t => zmenEmail({ uvod: { ...n.email.uvod, text: t } }), '', 3)}</label>
        </div>

        <h4>Připomínky (jen se souhlasem)</h4>
        <p className="desc">
          V textech jde použít <code>{'{sleva}'}</code> a <code>{'{kod}'}</code>. Kupón je buď společný
          kód, nebo zásoba jednorázových kódů z Upgates (každý zákazník dostane jiný — nejde přeposlat do
          slevové skupiny na Facebooku). Kód i zásoba jsou pro každý jazyk zvlášť — zákazník dostane kód
          svého jazyka. Když vzhled dosáhl na slevu od hodnoty nákupu, připomene se v e-mailu i ta.
        </p>
        {n.email.kroky.map((k, i) => {
          /* Starší nastavení: jeden kód pro všechny jazyky */
          const kupon = { ...k.kupon, kod: kodyTrhu(k.kupon.kod), zasoba: kodyTrhu(k.kupon.zasoba) };
          return (
          <div key={i} className={`zk-prodej-krok ${k.zapnuto ? '' : 'vypnuto'}`}>
            <div className="zk-prodej-krok-hlava">
              <label className="zk-zaskrt">
                <input type="checkbox" checked={k.zapnuto} onChange={e => zmenKrok(i, { zapnuto: e.target.checked })} />
                <b>Připomínka {i + 1}</b>
              </label>
              <label>po <input type="number" min={1} max={1440} value={k.poHodinach}
                onChange={e => zmenKrok(i, { poHodinach: Number(e.target.value) || 24 })} /> hodinách</label>
              <button className="icon-btn" data-tip="Odebrat připomínku"
                onClick={() => zmenEmail({ kroky: n.email.kroky.filter((_, j) => j !== i) })}>
                <Icon name="trash" size={13} />
              </button>
            </div>
            <div className="zk-prodej-mrizka zk-prodej-siroke">
              <label><span>Předmět</span>{textPole(k.predmet, t => zmenKrok(i, { predmet: t }))}</label>
              <label><span>Text</span>{textPole(k.text, t => zmenKrok(i, { text: t }), '', 3)}</label>
            </div>
            <div className="zk-prodej-jazyky zk-prodej-kupon">
              <b className="zk-prodej-radek">Kupón</b>
              {TRHY.map(t => <span key={t.id} className="zk-prodej-jazyk">{t.nazev}</span>)}
              <span />
              <span className="zk-prodej-radek">Co kupón dává</span>
              {TRHY.map(t => (
                <input key={t.id} className="zk-prodej-sleva" value={kupon.sleva[t.id]} placeholder={PRIKLAD_SLEVY[t.id]}
                  onChange={e => zmenKrok(i, { kupon: { ...kupon, sleva: { ...kupon.sleva, [t.id]: e.target.value } } })} />
              ))}
              <span />
              <span className="zk-prodej-radek">Společný kód</span>
              {TRHY.map(t => (
                <input key={t.id} className="zk-prodej-kod" value={kupon.kod[t.id]} placeholder="bez kupónu"
                  onChange={e => zmenKrok(i, { kupon: { ...kupon, kod: { ...kupon.kod, [t.id]: e.target.value } } })} />
              ))}
              <span />
              <span className="zk-prodej-radek" data-tip="Jeden kód na řádek; mají přednost před společným. Každý zákazník dostane jiný.">Jednorázové kódy</span>
              {TRHY.map(t => (
                <textarea key={t.id} className="zk-prodej-kod" rows={2} value={kupon.zasoba[t.id]} placeholder="jeden na řádek"
                  onChange={e => zmenKrok(i, { kupon: { ...kupon, zasoba: { ...kupon.zasoba, [t.id]: e.target.value } } })} />
              ))}
              <span />
            </div>
            {k.zapnuto && TRHY.filter(t => /\{sleva\}|\{kod\}/.test(k.predmet[t.id] + k.text[t.id]) && !kupon.kod[t.id] && !kupon.zasoba[t.id].trim()).map(t => (
              <p key={t.id} className="zk-prodej-chybi">Text {t.nazev} mluví o slevě, ale kupón pro {t.nazev} není vyplněný.</p>
            ))}
            {TRHY.some(t => kupon.zasoba[t.id].trim()) && (
              <p className="desc">
                V zásobě {TRHY.map(t => `${t.nazev} ${pocetKodu(kupon.zasoba[t.id])}`).join(' · ')} · až dojdou, použije se společný kód.
              </p>
            )}
          </div>
          );
        })}
        <button className="btn ghost" disabled={n.email.kroky.length >= 5} onClick={() => zmenEmail({
          kroky: [...n.email.kroky, {
            zapnuto: true, poHodinach: (n.email.kroky[n.email.kroky.length - 1]?.poHodinach ?? 24) + 48,
            predmet: prazdne(), text: prazdne(), kupon: { kod: prazdne(), zasoba: prazdne(), sleva: prazdne() }
          }]
        })}>＋ Přidat připomínku</button>

        <h4>Zkouška</h4>
        <div className="zk-akce" style={{ marginLeft: 0 }}>
          <input className="zk-prodej-test" type="email" placeholder="kam poslat zkoušku" value={testKomu}
            onChange={e => setTestKomu(e.target.value)} />
          <select value={testKrok} onChange={e => setTestKrok(Number(e.target.value))} aria-label="Který e-mail">
            <option value={0}>E-mail se vzhledem</option>
            {n.email.kroky.map((_, i) => <option key={i} value={i + 1}>Připomínka {i + 1}</option>)}
          </select>
          <button className="btn ghost" disabled={!!pracuje || !stav.maResend || !testKomu} onClick={async () => {
            setPracuje('Posílám zkoušku…');
            try {
              if (zmeneno) { setN(await api.zk.prodejUloz(n)); setZmeneno(false); }
              await api.zk.prodejTest(testKomu, testKrok, jazyk);
              toast(`Zkouška odeslána na ${testKomu} (${jazyk.toUpperCase()}).`);
            } catch (e: any) { toast(e.message, 'error'); }
            setPracuje('');
          }}><Icon name="send" size={13} /> Poslat zkoušku</button>
        </div>
      </section>

      <section>
        <h3>Zájemci</h3>
        {stav.zajemci.length === 0
          ? <p className="desc">Zatím nikdo. Objeví se tu každý, kdo si v kabině pošle vzhled.</p>
          : (
            <div className="zk-prodej-tabulka">
              <table>
                <thead><tr><th>Kdy</th><th>E-mail</th><th>Vzhled</th><th>Připomínky</th><th>Stav</th><th>Nákup</th></tr></thead>
                <tbody>
                  {stav.zajemci.map(z => (
                    <tr key={z.id} title={z.chyba || undefined}>
                      <td>{new Date(z.vytvoreno).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                      <td>{z.email} <span className="desc">{z.jazyk.toUpperCase()}</span></td>
                      <td>{z.obrazek ? <a href={z.obrazek} target="_blank" rel="noreferrer">{z.kusu} ks</a> : `${z.kusu} ks`} · {Math.round(z.suma).toLocaleString('cs-CZ')} {z.mena}</td>
                      <td>{z.odhlaseno ? 'odhlášen' : z.souhlas ? 'ano' : 'ne'}</td>
                      <td className={z.krok < 0 ? 'zk-prodej-spatne' : ''}>{stavKroku(z.krok, n.email.kroky.length)}{z.kupon ? ` · ${z.kupon}` : ''}</td>
                      <td>{z.nakoupeno ? <b>{z.nakoupeno} · {Math.round(z.nakupSuma).toLocaleString('cs-CZ')}</b> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>
    </div>
  );
}
