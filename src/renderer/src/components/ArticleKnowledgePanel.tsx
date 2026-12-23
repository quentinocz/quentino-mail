import { useEffect, useState } from 'react';
import type { ArticleKnowledge } from '@shared/types';
import { api } from '../api';
import { useToast } from '../toast';
import { pdfNaText } from '../pdftext';
import Icon from './Icon';
import { ArticleLinkPicker } from './ArticleBriefParts';

/**
 * Znalosti pro články.
 *
 * Patrik (23. 12.): „globálně k článkům dodávat soubory znalostí, kde
 * bychom nahráli různé příručky o stylu, o společenském oblečení, co se
 * k sobě hodí, a do znalostí přidali i jiné už napsané články". V zadání
 * článku se pak volí, jestli se o ně opřít. Do psaní jde jen to, co se
 * týká tématu, a pokyn zakazuje znalosti do článku cpát i si pravidla
 * vymýšlet.
 */
export default function ArticleKnowledgePanel({ langs }: { langs: { code: string; label: string }[] }) {
  const toast = useToast();
  const [rows, setRows] = useState<ArticleKnowledge[] | null>(null);
  const [busy, setBusy] = useState('');
  const [psani, setPsani] = useState<{ title: string; content: string } | null>(null);
  const [clanky, setClanky] = useState(false);
  const [detail, setDetail] = useState<{ row: ArticleKnowledge; text: string; upravy: string } | null>(null);

  const load = () => api.articles.knowledge.list().then(setRows).catch(e => toast(e.message, 'error'));
  useEffect(() => { void load(); }, []);

  const nahrat = async () => {
    setBusy('Vybírám soubory…');
    try {
      const res = await api.articles.knowledge.pick();
      let pridano = res.added.length;
      const chyby = [...res.errors];
      for (const one of res.pdf) {
        setBusy(`Čtu ${one.name}…`);
        try {
          const text = await pdfNaText(one.data);
          if (!text.trim()) { chyby.push(`${one.name}: v PDF není text (asi sken) — vlož text ručně.`); continue; }
          await api.articles.knowledge.add({ title: one.name.replace(/\.pdf$/i, ''), content: text, kind: 'soubor', fileName: one.name });
          pridano++;
        } catch (e: any) {
          chyby.push(`${one.name}: ${e.message}`);
        }
      }
      if (pridano) toast(`Přidáno do znalostí: ${pridano}`);
      if (chyby.length) toast(chyby.join(' · '), 'error');
      await load();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const ulozText = async () => {
    if (!psani) return;
    try {
      await api.articles.knowledge.add({ title: psani.title, content: psani.content });
      setPsani(null);
      toast('Text je ve znalostech');
      await load();
    } catch (e: any) { toast(e.message, 'error'); }
  };

  const pridatClanky = async (items: { id: number }[]) => {
    try {
      for (const one of items) await api.articles.knowledge.addArticle(one.id);
      toast(`Přidáno článků: ${items.length}`);
      await load();
    } catch (e: any) { toast(e.message, 'error'); }
  };

  const prepnout = async (row: ArticleKnowledge) => {
    try { await api.articles.knowledge.update(row.id, { enabled: !row.enabled }); await load(); }
    catch (e: any) { toast(e.message, 'error'); }
  };

  const smazat = async (row: ArticleKnowledge) => {
    if (!window.confirm(`Odebrat „${row.title}" ze znalostí? ${row.kind === 'clanek' ? 'Článek samotný zůstane.' : 'Text se smaže z aplikace.'}`)) return;
    try { await api.articles.knowledge.remove(row.id); await load(); }
    catch (e: any) { toast(e.message, 'error'); }
  };

  const otevrit = async (row: ArticleKnowledge) => {
    try { const text = await api.articles.knowledge.text(row.id); setDetail({ row, text, upravy: text }); }
    catch (e: any) { toast(e.message, 'error'); }
  };

  const ulozDetail = async () => {
    if (!detail) return;
    try {
      await api.articles.knowledge.update(detail.row.id, { content: detail.upravy, title: detail.row.title });
      setDetail(null);
      toast('Uloženo');
      await load();
    } catch (e: any) { toast(e.message, 'error'); }
  };

  const zapnute = (rows ?? []).filter(r => r.enabled);
  const znaku = zapnute.reduce((n, r) => n + r.chars, 0);

  return (
    <div className="modal-body ar-know-panel">
      <div className="ar-know-intro">
        <div>
          <h3><Icon name="book" size={15} /> Znalosti pro články</h3>
          <p>
            Příručky o stylu a etiketě, pravidla kombinování barev a látek, hotové články. AI se o ně při psaní
            opře, aby si nevymýšlela, co se k čemu hodí. Bere si z nich jen to, co se týká tématu, a do článku je necpe.
          </p>
          <p className="ig-muted">
            Zapnuto {zapnute.length} {zapnute.length === 1 ? 'zdroj' : zapnute.length < 5 ? 'zdroje' : 'zdrojů'}
            {' · '}{Math.round(znaku / 1000)} tis. znaků. Do jednoho článku jde nejvýš asi 24 tisíc znaků —
            z větších znalostí jen úryvky k tématu.
          </p>
        </div>
        <div className="ar-know-actions">
          <button className="btn primary" onClick={nahrat} disabled={!!busy}>
            {busy ? <><span className="spinner-inline" /> {busy}</> : <><Icon name="upload" size={13} /> Nahrát soubory</>}
          </button>
          <button className="btn ghost" onClick={() => setPsani({ title: '', content: '' })}>
            <Icon name="pen" size={13} /> Vložit text
          </button>
          <button className="btn ghost" onClick={() => setClanky(true)}>
            <Icon name="fileText" size={13} /> Přidat článek
          </button>
          <small className="ig-muted">PDF, Word (.docx), text, Markdown, HTML</small>
        </div>
      </div>

      {psani && (
        <div className="ar-know-new">
          <input autoFocus value={psani.title} onChange={e => setPsani({ ...psani, title: e.target.value })}
            placeholder="Název (např. Barvy kravat k oblekům)" />
          <textarea rows={8} value={psani.content} onChange={e => setPsani({ ...psani, content: e.target.value })}
            placeholder="Vlož text příručky, pravidla nebo poznámky. Nadpisy začni ## — podle nich se text dělí na úryvky." />
          <div className="ar-know-new-foot">
            <span className="ig-muted">{psani.content.length.toLocaleString('cs-CZ')} znaků</span>
            <span style={{ flex: 1 }} />
            <button className="btn ghost" onClick={() => setPsani(null)}>Zrušit</button>
            <button className="btn primary" disabled={!psani.content.trim()} onClick={ulozText}>
              <Icon name="check" size={13} /> Uložit do znalostí
            </button>
          </div>
        </div>
      )}

      {rows !== null && rows.length === 0 && !psani && (
        <div className="ar-empty">
          <Icon name="book" size={28} />
          <b>Zatím žádné znalosti</b>
          <p>Nahraj první příručku nebo přidej hotový článek. V zadání článku pak stačí nechat zapnuté „Opřít se o znalosti".</p>
        </div>
      )}

      <div className="ar-know-rows">
        {(rows ?? []).map(row => (
          <div key={row.id} className={`ar-know-row ${row.enabled ? '' : 'off'}`}>
            <span className="ar-know-ico">
              <Icon name={row.kind === 'clanek' ? 'fileText' : row.kind === 'soubor' ? 'paperclip' : 'pen'} size={15} />
            </span>
            <div className="ar-know-main">
              <b>{row.title}</b>
              <small className="ig-muted">
                {row.kind === 'clanek' ? 'článek z aplikace — text se bere vždy aktuální' : row.kind === 'soubor' ? row.fileName : 'vložený text'}
                {' · '}{row.chars.toLocaleString('cs-CZ')} znaků · {new Date(row.updatedAt).toLocaleDateString('cs-CZ')}
              </small>
              <p>{row.preview}{row.chars > row.preview.length ? '…' : ''}</p>
            </div>
            <div className="ar-know-tools">
              <label className="ar-switch inline" data-tip={row.enabled ? 'Používá se při psaní' : 'Vypnuté — při psaní se nepoužije'}>
                <input type="checkbox" checked={row.enabled} onChange={() => void prepnout(row)} />
                <span><b>{row.enabled ? 'Zapnuto' : 'Vypnuto'}</b></span>
              </label>
              <button className="icon-btn" data-tip="Zobrazit text" onClick={() => void otevrit(row)}>
                <Icon name="eye" size={14} />
              </button>
              <button className="icon-btn ar-del" data-tip="Odebrat ze znalostí" onClick={() => void smazat(row)}>
                <Icon name="trash" size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>

      {clanky && (
        <ArticleLinkPicker title="Články do znalostí" action="Přidat do znalostí" langs={langs}
          have={(rows ?? []).filter(r => r.kind === 'clanek' && r.articleId).map(r => r.articleId as number)}
          onAdd={items => void pridatClanky(items)} onClose={() => setClanky(false)} />
      )}

      {detail && (
        <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setDetail(null); }}>
          <div className="modal ar-picker ar-know-detail">
            <div className="modal-head">
              <div className="modal-title"><Icon name="book" size={16} /> {detail.row.title}</div>
              <span style={{ flex: 1 }} />
              <button className="icon-btn" onClick={() => setDetail(null)}><Icon name="x" size={16} /></button>
            </div>
            <div className="modal-body">
              {detail.row.kind === 'clanek' ? (
                <>
                  <p className="ig-muted">Text článku se bere vždy aktuální — upravuje se v článku samotném.</p>
                  <pre className="ar-know-text">{detail.text}</pre>
                </>
              ) : (
                <textarea className="ar-know-edit" value={detail.upravy}
                  onChange={e => setDetail({ ...detail, upravy: e.target.value })} />
              )}
            </div>
            <div className="modal-foot">
              <span className="ig-muted">{detail.upravy.length.toLocaleString('cs-CZ')} znaků</span>
              <span style={{ flex: 1 }} />
              <button className="btn ghost" onClick={() => setDetail(null)}>Zavřít</button>
              {detail.row.kind !== 'clanek' && (
                <button className="btn primary" disabled={detail.upravy === detail.text || !detail.upravy.trim()} onClick={ulozDetail}>
                  <Icon name="save" size={13} /> Uložit
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
