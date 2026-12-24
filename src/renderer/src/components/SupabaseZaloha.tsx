import { useEffect, useState } from 'react';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';

/**
 * Denní záloha dat, která jsou jen v Supabase (chat, zdroje objednávek,
 * zájemci z kabiny) — a přehled, jestli některý projekt právě neleží.
 */
export default function SupabaseZaloha() {
  const toast = useToast();
  const [stav, setStav] = useState<{ slozka: string; kdy?: string } | null>(null);
  const [vypadky, setVypadky] = useState<{ host: string; minut: number; restart: string }[]>([]);
  const [busy, setBusy] = useState(false);
  /* V telefonu záloha neběží (kanál je jen na počítači) — karta se neukáže */
  const [jen, setJen] = useState(true);

  useEffect(() => {
    api.supabase.zaloha().then(s => (s ? setStav(s) : setJen(false))).catch(() => setJen(false));
    api.supabase.vypadky().then(v => setVypadky(Array.isArray(v) ? v : [])).catch(() => setVypadky([]));
  }, []);

  const ted = async () => {
    setBusy(true);
    try {
      const r = await api.supabase.zaloha(true);
      if (r.preskoceno) { toast(`Záloha: ${r.preskoceno}`); return; }
      const chyby = Object.entries(r.tabulky).filter(([, v]) => typeof v === 'string');
      const radku = Object.values(r.tabulky).filter(v => typeof v === 'number').reduce((a, b) => a + (b as number), 0);
      toast(chyby.length
        ? `Záloha uložena (${radku} řádků), bez: ${chyby.map(([k]) => k.split('/').pop()).join(', ')}`
        : `Záloha uložena — ${radku} řádků.`);
      setStav(await api.supabase.zaloha());
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!jen) return null;
  return (
    <div className="sb-zaloha">
      {vypadky.map(v => (
        <div key={v.host} className="sb-row warn">
          <Icon name="zap" size={13} />
          <div className="sb-text">
            <b>Supabase neodpovídá {v.minut ? `už ${v.minut} min` : 'právě teď'}</b>
            <small>{v.host} · <a href={v.restart} target="_blank" rel="noreferrer">restartovat projekt</a></small>
          </div>
        </div>
      ))}
      <div className="desc">
        Konverzace z chatu, zdroje objednávek a zájemci z kabiny jsou jen v Supabase.
        Aplikace je jednou denně stáhne do sdílené složky (podsložka „Supabase-zalohy",
        bez ní do složky aplikace) a drží posledních 14 dní.
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn ghost" disabled={busy} onClick={ted}>
          {busy ? <span className="spinner-inline" /> : <Icon name="download" size={14} />} Zálohovat teď
        </button>
        {stav && (
          <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
            {stav.kdy ? `Naposledy ${new Date(stav.kdy).toLocaleString('cs-CZ')}` : 'Zatím žádná'} · {stav.slozka}
          </span>
        )}
      </div>
    </div>
  );
}
