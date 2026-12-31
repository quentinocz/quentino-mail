import { useCallback, useEffect, useState } from 'react';
import type { HlidacStav } from '@shared/types';
import { api } from '../api';
import Icon from './Icon';

/**
 * Hlídač v Supabase — nastavení → Telefon.
 *
 * Na počítači se tu nasazuje, vkládá se klíč od Applu a je vidět, jestli
 * všechno běží. V telefonu ukazuje jen to, co se telefonu týká.
 */
interface Props {
  toast: (text: string, kind?: 'info' | 'error') => void;
  ntfy: boolean;
  onNtfy: (on: boolean) => void;
}

const TOKENY = 'https://supabase.com/dashboard/account/tokens';

function pred(iso: string | null | undefined): string {
  const ms = Date.now() - Date.parse(iso ?? '');
  if (!Number.isFinite(ms)) return 'zatím nikdy';
  const min = Math.round(ms / 60_000);
  if (min < 1) return 'před chvílí';
  if (min < 60) return `před ${min} min`;
  return new Date(iso as string).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function Radek({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <div className="hlidac-radek" data-ok={ok}>
      <Icon name={ok ? 'check' : 'alert'} size={14} /><span>{children}</span>
    </div>
  );
}

export default function HlidacCard({ toast, ntfy, onNtfy }: Props) {
  const [stav, setStav] = useState<HlidacStav | null>(null);
  const [bezi, setBezi] = useState('');
  const [krok, setKrok] = useState('');
  const [token, setToken] = useState('');
  const [rucne, setRucne] = useState<{ sql: string; kod: string; klic: string; ref: string } | null>(null);
  const [apns, setApns] = useState({ p8: '', keyId: '', teamId: '', soubor: '' });
  const [menitApns, setMenitApns] = useState(false);

  const nacti = useCallback(() => api.hlidac.stav().then(setStav).catch(() => setStav(null)), []);
  useEffect(() => { void nacti(); return api.on('hlidac:krok', (p: any) => setKrok(String(p?.text ?? ''))); }, [nacti]);

  const run = async (co: string, prace: () => Promise<void>) => {
    setBezi(co); setKrok('');
    try { await prace(); } catch (e: any) { toast(e?.message ?? String(e), 'error'); } finally { setBezi(''); setKrok(''); }
  };
  const kopiruj = (co: string, text: string) => navigator.clipboard.writeText(text).then(() => toast(`${co} zkopírováno.`));

  const zkus = () => run('test', async () => {
    const r = await api.hlidac.test();
    if (!r.ok) throw new Error(r.chyba || 'Není kam poslat — chybí telefon i ntfy.');
    toast(r.push > 0 ? `Odesláno přímo do aplikace (${r.push}×).` : 'Odesláno přes ntfy.');
    await nacti();
  });

  if (!stav) return null;

  if (stav.telefon) {
    const t = stav.telefon;
    return (
      <div className="hlidac">
        <h4>Upozornění přímo v aplikaci</h4>
        {!stav.zapnuto
          ? <Radek ok={false}>Hlídač zatím není zapnutý. Zapíná se na počítači v Nastavení → Telefon; sem dorazí sdílenou složkou.</Radek>
          : <>
            <Radek ok={t.povoleno}>{t.povoleno ? 'Upozornění jsou povolená' : 'Upozornění jsou vypnutá v Nastavení iPhonu → Quentino App'}</Radek>
            <Radek ok={t.prihlaseno}>{t.prihlaseno ? 'Tenhle telefon je přihlášený k odběru' : (t.chyba || 'Přihlašuji…')}</Radek>
            {stav.error && <Radek ok={false}>{stav.error}</Radek>}
            <button className="btn primary" disabled={!!bezi} onClick={zkus}><Icon name="phone" size={14} /> Poslat zkušební</button>
          </>}
      </div>
    );
  }

  const nasad = () => run('nasad', async () => {
    setStav(await api.hlidac.nainstaluj(token));
    setToken('');
    toast('Hlídač běží.');
  });

  const formularNasazeni = (
    <>
      <ol className="hlidac-kroky">
        <li>
          <button className="btn ghost" onClick={() => api.shell.openUrl(TOKENY)}>Otevřít Supabase → Access Tokens</button>
          {' '}a dej <b>Generate new token</b> (platnost stačí jeden den).
        </li>
        <li>Token vlož sem. Použije se jednou a neukládá se.</li>
      </ol>
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="password" value={token} placeholder="sbp_…" className="mono" style={{ flex: 1 }} autoComplete="off"
          onChange={e => setToken(e.target.value)} />
        <button className="btn primary" disabled={!token.trim() || !!bezi} onClick={nasad}>
          {bezi === 'nasad' ? <span className="spinner-inline" /> : null} {stav.zapnuto ? 'Aktualizovat hlídače' : 'Nasadit hlídače'}
        </button>
      </div>
      {krok && <div className="desc">{krok}</div>}
      <button className="btn ghost" style={{ marginTop: 6 }} onClick={() => run('rucne', async () => setRucne(rucne ? null : await api.hlidac.podklady()))}>
        {rucne ? 'Skrýt ruční postup' : 'Radši ručně'}
      </button>
      {rucne && (
        <ol className="hlidac-kroky">
          <li>Supabase → SQL Editor: vlož a spusť. <button className="btn ghost" onClick={() => kopiruj('SQL', rucne.sql)}><Icon name="copy" size={13} /> SQL</button></li>
          <li>Edge Functions → Secrets: přidej <code>HLIDAC_KLIC</code>. <button className="btn ghost" onClick={() => kopiruj('Klíč', rucne.klic)}><Icon name="copy" size={13} /> Klíč</button></li>
          <li>Edge Functions → Deploy a new function → Via Editor: název <code>hlidac</code>, celý obsah nahraď. <button className="btn ghost" onClick={() => kopiruj('Kód', rucne.kod)}><Icon name="copy" size={13} /> Kód</button></li>
          <li>U funkce v Settings vypni <b>Verify JWT</b> (ověřuje se vlastním klíčem).</li>
          <li><button className="btn primary" disabled={!!bezi} onClick={() => run('propoj', async () => { setStav(await api.hlidac.propoj()); setRucne(null); toast('Hlídač běží.'); })}>Hotovo, propojit</button></li>
        </ol>
      )}
    </>
  );

  if (!stav.zapnuto) {
    return (
      <div className="hlidac">
        <h4>Hlídač — upozornění i s vypnutým počítačem</h4>
        <div className="desc">
          Každou minutu se ze Supabase podívá do schránky a na chat a pošle upozornění na telefon. Nic nestojí.
          Hesla ke schránkám budou v tvém projektu Supabase uložená <b>zašifrovaně</b>; zprávy se jen čtou
          a neoznačují se jako přečtené. Mac zůstane jako záloha.
        </div>
        {stav.projekt ? formularNasazeni : <Radek ok={false}>Nejdřív vyplň adresu Supabase projektu v Nastavení chatu.</Radek>}
      </div>
    );
  }

  const zivy = Date.now() - Date.parse(stav.beh || '') < 5 * 60_000;
  return (
    <div className="hlidac">
      <h4>Hlídač</h4>
      {stav.error
        ? <Radek ok={false}>Hlídač neodpovídá: {stav.error}. Upozornění teď posílá tenhle Mac.</Radek>
        : <>
          <Radek ok={zivy}>Poslední kontrola {pred(stav.beh)}{zivy ? '' : ' — plánovač v Supabase nejspíš neběží'}</Radek>
          {stav.ucty.map(u => (
            <Radek key={u.email} ok={u.hlida && !u.chyba}>{u.email}{u.chyba ? `: ${u.chyba}` : u.hlida ? ' — hlídá se' : ' — čeká na první kontrolu'}</Radek>
          ))}
          {stav.ucty.length === 0 && <Radek ok={false}>Žádná schránka. Zkontroluj, že má účet uložené heslo.</Radek>}
          <Radek ok={!!stav.apns && stav.telefony.length > 0}>
            {!stav.apns ? 'Push přímo do aplikace čeká na klíč od Applu — zatím chodí přes ntfy'
              : stav.telefony.length === 0 ? 'Klíč od Applu je vložený, zatím se nepřihlásil žádný telefon'
                : `Přímo do aplikace: ${stav.telefony.map(t => t.nazev || 'telefon').join(', ')}`}
          </Radek>
          {stav.push?.chyba && <Radek ok={false}>Poslední odeslání: {stav.push.chyba}</Radek>}
        </>}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '8px 0' }}>
        <button className="btn primary" disabled={!!bezi} onClick={zkus}><Icon name="phone" size={14} /> Poslat zkušební</button>
        <button className="btn ghost" disabled={!!bezi} onClick={() => run('stav', async () => { await nacti(); })}><Icon name="refresh" size={14} /> Obnovit</button>
        <button className="btn ghost" disabled={!!bezi} onClick={() => run('vypni', async () => {
          const { sql } = await api.hlidac.vypni();
          await navigator.clipboard.writeText(sql);
          toast('Vypnuto v aplikaci. SQL, které hlídače odstraní i ze Supabase, je ve schránce — vlož ho do SQL Editoru.');
          await nacti();
        })}>Vypnout</button>
      </div>

      {(!stav.apns || menitApns) ? (
        <div className="field">
          <label>Klíč pro push od Applu</label>
          <div className="desc">
            developer.apple.com → Certificates, Identifiers &amp; Profiles → Keys → plus → zaškrtni
            <b> Apple Push Notifications service (APNs)</b> (Sandbox &amp; Production) → stáhni soubor .p8. Stáhnout jde jen jednou.
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label className="btn ghost">
              <Icon name="upload" size={13} /> {apns.soubor || 'Vybrat .p8'}
              <input type="file" accept=".p8" hidden onChange={async e => {
                const f = e.target.files?.[0];
                if (!f) return;
                const p8 = await f.text();
                setApns(a => ({ ...a, p8, soubor: f.name, keyId: /AuthKey_([A-Z0-9]{10})/.exec(f.name)?.[1] ?? a.keyId }));
              }} />
            </label>
            <input value={apns.keyId} placeholder="Key ID" className="mono" style={{ width: 130 }} onChange={e => setApns({ ...apns, keyId: e.target.value })} />
            <input value={apns.teamId} placeholder="Team ID" className="mono" style={{ width: 130 }} onChange={e => setApns({ ...apns, teamId: e.target.value })} />
            <button className="btn primary" disabled={!apns.p8 || !!bezi} onClick={() => run('apns', async () => {
              setStav(await api.hlidac.apns(apns)); setApns({ p8: '', keyId: '', teamId: '', soubor: '' }); setMenitApns(false); toast('Klíč uložen.');
            })}>Uložit klíč</button>
          </div>
        </div>
      ) : (
        <>
          <label className="check-row">
            <input type="checkbox" checked={ntfy} onChange={e => onNtfy(e.target.checked)} />
            Posílat i přes ntfy (vypni, až budou mít všichni aplikaci s pushem)
          </label>
          <button className="btn ghost" onClick={() => setMenitApns(true)}>Změnit klíč od Applu</button>
        </>
      )}
      {stav.stary && <><Radek ok={false}>V Supabase běží starší verze hlídače, než jakou má aplikace.</Radek>{formularNasazeni}</>}
    </div>
  );
}
