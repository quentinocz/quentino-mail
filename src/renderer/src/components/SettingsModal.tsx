import { useCallback, useEffect, useState } from 'react';
import type { AccountPublic, AccountConfig, Settings, CategoryRule, Category, KnowledgeDoc, Person, FeedStatus, MailLang,
  OrderFeed, OrderFeedStatus, OrderStats, LiveStatus, ShorthandRow, ShorthandView, Ga4Config,
  PplSetup, PacketaSetup, InvoiceSetup, BalikovnaSetup, PortalLogin, PplApiProdukty } from '@shared/types';
import { CATEGORY_LABELS } from '@shared/types';
import { api } from '../api';
import type { PplApiNastaveni } from '../api';
import type { CpostApiNastaveni } from '@shared/types';
import { useToast } from '../toast';
import Icon from './Icon';
import SupabaseZaloha from './SupabaseZaloha';
import ModelyAi from './ModelyAi';
import HelpButton from './HelpPanel';
import UpdateCard from './UpdateCard';
import HlidacCard from './HlidacCard';
import VyberSouboruNastaveni from './VyberSouboruNastaveni';
import TiskTelefonu from './TiskTelefonu';
import { jeIos, useIsPhone } from '../mobile';
import { buildBrandSignature, DEFAULT_SIG_CONFIG } from '../signature';

type Tab = 'accounts' | 'persons' | 'ai' | 'knowledge' | 'rules' | 'sync' | 'phone' | 'menu' | 'tisk';
/** Na telefonu je záložka AI rozdělená — na Macu je to jedna dlouhá stránka */
type Cast = 'ai' | 'vzhled' | 'eshop' | 'doprava' | 'analytika';

interface Sekce { tab: Tab; cast?: Cast; icon: string; nazev: string; popis?: string }
const SEKCE: Sekce[][] = [
  [
    { tab: 'accounts', icon: 'mail', nazev: 'Účty a podpisy' },
    { tab: 'phone', icon: 'phone', nazev: 'Upozornění', popis: 'Pošta, objednávky a chat' },
    { tab: 'ai', cast: 'vzhled', icon: 'sun', nazev: 'Vzhled a obrázky' }
  ],
  [
    { tab: 'tisk', icon: 'printer', nazev: 'Tisk', popis: 'Faktury, štítky, tiskárny' },
    { tab: 'ai', cast: 'doprava', icon: 'truck', nazev: 'Doprava a doklady', popis: 'Zásilkovna, PPL, Balíkovna, administrace' },
    { tab: 'ai', cast: 'eshop', icon: 'bag', nazev: 'E-shop a feedy', popis: 'Upgates, objednávky, katalog, zásoby' },
    { tab: 'ai', cast: 'analytika', icon: 'eye', nazev: 'Google Analytics' }
  ],
  [
    { tab: 'ai', cast: 'ai', icon: 'sparkles', nazev: 'AI', popis: 'Klíč, modely, znění značky' },
    { tab: 'knowledge', icon: 'fileText', nazev: 'Znalosti' },
    { tab: 'persons', icon: 'user', nazev: 'Osoby' },
    { tab: 'rules', icon: 'sliders', nazev: 'Třídění pošty' }
  ],
  [
    { tab: 'sync', icon: 'refresh', nazev: 'Synchronizace a trezor', popis: 'Sdílená složka, hesla mezi zařízeními' }
  ]
];

interface SyncCfg { folder: string | null; enabled: boolean; lastRun: string | null; lastResult: string | null }

const EMPTY_ACCOUNT: AccountConfig = {
  name: 'Quentino',
  email: '',
  imapHost: '',
  imapPort: 993,
  imapSecure: true,
  smtpHost: '',
  smtpPort: 465,
  smtpSecure: true,
  username: '',
  password: '',
  signatureHtml: '',
  sigConfig: null,
  logoPath: null,
  color: '#7c5cff'
};

/** Kulatý náhled fotky osoby (v UI; v e-mailu se řeší inline styly). */
function PersonAvatar({ person, size = 40 }: { person: Person; size?: number }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (person.photoPath) {
      api.files.readAsDataUrl(person.photoPath).then(u => { if (!cancelled) setUrl(u); }).catch(() => {});
    } else {
      setUrl(null);
    }
    return () => { cancelled = true; };
  }, [person.photoPath]);
  if (url) {
    return <img src={url} alt={person.name} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />;
  }
  return (
    <div style={{
      width: size, height: size, borderRadius: '50%', background: 'var(--accent-soft)', color: 'var(--accent-dark)',
      display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, flexShrink: 0
    }}>{person.name.charAt(0).toUpperCase()}</div>
  );
}

interface Props {
  accounts: AccountPublic[];
  onClose: () => void;
  onAccountsChanged: () => void;
  onSettingsChanged: () => void;
}

export default function SettingsModal(p: Props) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('ai');
  const phone = useIsPhone();
  const [cast, setCast] = useState<Cast>('ai');
  /* Část záložky AI: na Macu je vidět všechno, na telefonu jen vybraná */
  const je = (c: Cast) => !phone || cast === c;
  useEffect(() => { setTab(p.accounts.length === 0 ? 'accounts' : phone ? 'menu' : 'ai'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** Verze běžící aplikace — po vydání je dobré vidět, jestli běží to nové */
  const [version, setVersion] = useState('');

  useEffect(() => {
    api.app.version().then(info => setVersion(info.version)).catch(() => {});
  }, []);

  const freshSigConfig = (email = '') => ({
    ...DEFAULT_SIG_CONFIG,
    names: { ...DEFAULT_SIG_CONFIG.names },
    emails: { cz: email, sk: email, en: email },
    taglines: { ...DEFAULT_SIG_CONFIG.taglines },
    webs: { ...DEFAULT_SIG_CONFIG.webs }
  });
  const [editing, setEditing] = useState<AccountConfig | null>(
    p.accounts.length === 0 ? { ...EMPTY_ACCOUNT, sigConfig: freshSigConfig() } : null
  );
  const [settings, setSettings] = useState<Settings | null>(null);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  /** Panel pro heslo k záloze — 'export' při ukládání, 'unlock' při obnově zamčeného souboru */
  const [backupBox, setBackupBox] = useState<'export' | 'unlock' | null>(null);
  const [backupPass, setBackupPass] = useState('');
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [sigPrevLang, setSigPrevLang] = useState<MailLang>('cz');
  const [knowledge, setKnowledge] = useState<KnowledgeDoc[]>([]);
  const [editingDoc, setEditingDoc] = useState<{ id?: number; title: string; content: string } | null>(null);
  const [persons, setPersons] = useState<Person[]>([]);
  const [feed, setFeed] = useState<FeedStatus | null>(null);
  const [aiUsage, setAiUsage] = useState<{ month: string; calls: number; inputTokens: number; outputTokens: number; estUsd: number } | null>(null);
  const [syncCfg, setSyncCfg] = useState<SyncCfg | null>(null);
  const [upgates, setUpgates] = useState<{ url: string; login: string; hasKey: boolean } | null>(null);
  const [upgatesKeyInput, setUpgatesKeyInput] = useState('');
  const [editingPerson, setEditingPerson] = useState<{
    id?: number; name: string;
    positions: { cz: string; sk: string; en: string };
    displayNames: { cz: string; sk: string; en: string };
    photoPath: string | null;
  } | null>(null);
  const [personPhotoPreview, setPersonPhotoPreview] = useState<string | null>(null);
  /** SQL pro Supabase — ukazuje se až na vyžádání, je to dlouhé */
  const [chatSql, setChatSql] = useState<string | null>(null);
  /** Stav živého propojení telefonu a počítače */
  const [live, setLive] = useState<LiveStatus>({
    enabled: false, channel: '', connected: false, error: null
  });
  const [sqlCopied, setSqlCopied] = useState(false);

  useEffect(() => {
    api.settings.get().then(setSettings).catch(() => {});
    api.knowledge.list().then(setKnowledge).catch(() => {});
    api.persons.list().then(setPersons).catch(() => {});
    api.products.status().then(setFeed).catch(() => {});
    api.ai.usage().then(setAiUsage).catch(() => {});
    api.appsync.get().then(setSyncCfg).catch(() => {});
    api.upgates.config().then(setUpgates).catch(() => {});
    api.live.status().then(setLive).catch(() => {});
  }, []);

  // Spojení se navazuje na pozadí, takže se stav hlásí sám
  useEffect(() => api.on('live:state', (s: LiveStatus) => setLive(s)), []);

  useEffect(() => {
    if (editing?.logoPath) {
      api.files.readAsDataUrl(editing.logoPath).then(setLogoPreview).catch(() => setLogoPreview(null));
    } else {
      setLogoPreview(null);
    }
  }, [editing?.logoPath]);

  useEffect(() => {
    if (editingPerson?.photoPath) {
      api.files.readAsDataUrl(editingPerson.photoPath).then(setPersonPhotoPreview).catch(() => setPersonPhotoPreview(null));
    } else {
      setPersonPhotoPreview(null);
    }
  }, [editingPerson?.photoPath]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(null); }
  };

  const set = (patch: Partial<AccountConfig>) => setEditing(e => (e ? { ...e, ...patch } : e));

  const testAccount = () => run('test', async () => {
    if (!editing) return;
    await api.accounts.test({
      imapHost: editing.imapHost, imapPort: editing.imapPort, imapSecure: editing.imapSecure,
      smtpHost: editing.smtpHost, smtpPort: editing.smtpPort, smtpSecure: editing.smtpSecure,
      username: editing.username, password: editing.password ?? ''
    });
    toast('Připojení k IMAP i SMTP funguje.');
  });

  const saveAccount = () => run('save', async () => {
    if (!editing) return;
    if (!editing.email || !editing.imapHost || !editing.smtpHost || !editing.username) {
      toast('Vyplň e-mail, servery a přihlašovací jméno.', 'error');
      return;
    }
    await api.accounts.save(editing);
    toast('Účet uložen.');
    setEditing(null);
    p.onAccountsChanged();
  });

  const pickLogo = () => run('logo', async () => {
    const path = await api.files.pickImage();
    if (path) set({ logoPath: path });
  });

  /** Zajistí, že účet má inicializovaný strukturovaný podpis (s e-mailem účtu). */
  const openAccountEditor = (acc: AccountConfig) => {
    setEditing({ ...acc, sigConfig: acc.sigConfig ?? freshSigConfig(acc.email) });
  };

  const setSig = (patch: Partial<NonNullable<AccountConfig['sigConfig']>>) =>
    setEditing(e => (e && e.sigConfig ? { ...e, sigConfig: { ...e.sigConfig, ...patch } } : e));

  /**
   * Nastavení telefonu se ukládá rovnou při změně.
   *
   * Záložka nemá vlastní tlačítko „Uložit" a mít ho tu nemusí — jenže tím se
   * vygenerované téma po zavření okna ztrácelo, protože jediné ukládání
   * v okně visí na tlačítku v záložce AI. Zápis do databáze je levný, tak se
   * dělá hned; nic se nemá kde ztratit.
   */
  const saveNotify = (patch: Partial<Settings>) => {
    setSettings(s => (s ? { ...s, ...patch } : s));
    void api.settings.save(patch).catch((e: any) => toast(e.message, 'error'));
  };

  const saveAi = () => run('saveAi', async () => {
    if (!settings) return;
    await api.settings.save({
      ...(apiKeyInput ? { anthropicApiKey: apiKeyInput } : {}),
      brandPrompt: settings.brandPrompt,
      autoSummarize: settings.autoSummarize,
      autoCategorize: settings.autoCategorize,
      autoTranslate: settings.autoTranslate,
      loadRemoteImages: settings.loadRemoteImages,
      notifyNewMail: settings.notifyNewMail,
      autoSummarizeCategories: settings.autoSummarizeCategories,
      contactInfo: settings.contactInfo,
      productFeedUrl: settings.productFeedUrl,
      adminOrderRef: settings.adminOrderRef,
      voucherLogo: settings.voucherLogo,
      theme: settings.theme
    });
    setApiKeyInput('');
    toast('Nastavení AI uloženo.');
    setSettings(await api.settings.get());
    p.onSettingsChanged();
  });

  const saveRules = () => run('saveRules', async () => {
    if (!settings) return;
    await api.settings.save({ categoryRules: settings.categoryRules });
    toast('Pravidla uložena.');
    p.onSettingsChanged();
  });

  const updateRule = (i: number, patch: Partial<CategoryRule>) => {
    setSettings(s => s ? { ...s, categoryRules: s.categoryRules.map((r, j) => (j === i ? { ...r, ...patch } : r)) } : s);
  };

  const toggleSummarizeCat = (c: Category) => {
    setSettings(s => {
      if (!s) return s;
      const has = s.autoSummarizeCategories.includes(c);
      return { ...s, autoSummarizeCategories: has ? s.autoSummarizeCategories.filter(x => x !== c) : [...s.autoSummarizeCategories, c] };
    });
  };

  const saveDoc = () => run('saveDoc', async () => {
    if (!editingDoc || !editingDoc.title.trim()) { toast('Vyplň název dokumentu.', 'error'); return; }
    setKnowledge(await api.knowledge.save(editingDoc));
    setEditingDoc(null);
    toast('Dokument uložen — AI ho od teď používá při návrzích odpovědí.');
  });

  const importDoc = () => run('import', async () => {
    const res = await api.knowledge.importFile();
    if (res) setEditingDoc(res);
  });

  const savePerson = () => run('savePerson', async () => {
    if (!editingPerson || !editingPerson.name.trim()) { toast('Vyplň jméno osoby.', 'error'); return; }
    setPersons(await api.persons.save(editingPerson));
    setEditingPerson(null);
    toast('Osoba uložena — vybereš ji při psaní zprávy v poli „Podepsán".');
  });

  const setDefaultPerson = (id: number | null) => run('defPerson', async () => {
    await api.settings.save({ defaultPersonId: id });
    setSettings(await api.settings.get());
    p.onSettingsChanged();
    toast(id ? 'Výchozí osoba nastavena.' : 'Výchozí osoba zrušena.');
  });

  /** Po importu je potřeba přenačíst všechno, co se mohlo změnit. */
  const reloadAfterImport = async (msg: string) => {
    toast(msg);
    setSettings(await api.settings.get());
    setKnowledge(await api.knowledge.list());
    setPersons(await api.persons.list());
    p.onAccountsChanged();
    p.onSettingsChanged();
    /*
     * Ke složce musí dát svolení člověk, to žádná záloha nepřenese. Je to ale
     * jediný zbylý krok, tak se nabídne hned — jinak by chyběly štítky,
     * faktury, reklamy i další synchronizace a nebylo by vidět proč.
     */
    if (jeIos()) {
      const sync = await api.appsync.get().catch(() => null);
      if (sync && !sync.folder && window.confirm('Skoro hotovo. Zbývá vybrat sdílenou složku — tu, kterou používá Mac. Přes ni chodí štítky, faktury a reklamy. Vybrat teď?')) {
        const folder = await api.appsync.pickFolder();
        if (folder) {
          setSyncCfg(await api.appsync.save({ folder, enabled: true }));
          toast(`Synchronizace: ${await api.appsync.run()}`);
        }
      }
    }
  };

  const exportCfg = () => run('export', async () => {
    const path = await api.config.export(backupPass.trim() || undefined);
    if (!path) return;
    setBackupBox(null);
    setBackupPass('');
    toast(backupPass.trim()
      ? 'Záloha uložena a zamčená heslem — obsahuje účty, hesla, klíče i obrázky.'
      : 'Záloha uložena — obsahuje účty, hesla, klíče i obrázky. Ulož ji na bezpečné místo.');
  });

  /** Telefon: o úroveň zpět — z úpravy do seznamu, ze sekce do nabídky */
  const zpet = () => {
    if (tab === 'accounts' && editing && p.accounts.length) { setEditing(null); return; }
    if (tab === 'persons' && editingPerson) { setEditingPerson(null); return; }
    if (tab === 'knowledge' && editingDoc) { setEditingDoc(null); return; }
    setTab('menu');
  };

  const importCfg = () => run('importCfg', async () => {
    const res = await api.config.import();
    if (!res) return;
    if (res.needPassphrase) {
      setBackupBox('unlock');
      setBackupPass('');
      toast('Záloha je zamčená heslem — zadej ho níž.');
      return;
    }
    if (res.message) await reloadAfterImport(res.message);
  });

  const unlockImport = () => run('importCfg', async () => {
    const res = await api.config.importUnlock(backupPass);
    setBackupBox(null);
    setBackupPass('');
    await reloadAfterImport(res.message);
  });

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) p.onClose(); }}>
      <div className="modal">
        {phone ? (
          <div className="modal-head">
            {tab !== 'menu' && (
              <button className="icon-btn m-krok-zpet" aria-label="Zpět" onClick={zpet}><Icon name="chevLeft" size={20} /></button>
            )}
            <span className="modal-title">{tab === 'menu' ? 'Nastavení'
              : editing && tab === 'accounts' ? (editing.email || 'Nový účet')
                : SEKCE.flat().find(x => x.tab === tab && (!x.cast || x.cast === cast))?.nazev}</span>
            <span style={{ flex: 1 }} />
            <HelpButton topic="settings" />
            <button className="icon-btn" aria-label="Zavřít" onClick={p.onClose}><Icon name="x" size={17} /></button>
          </div>
        ) : (
        <div className="modal-head">
          <span>Nastavení</span>
          {/* Po vydání je užitečné vidět, jestli běží to, co se právě sestavilo */}
          <span className="set-version">{version ? `verze ${version}` : ''}</span>
          <HelpButton topic="settings" />
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <button className="toolbar-btn" disabled={busy === 'export'}
              onClick={() => { setBackupBox('export'); setBackupPass(''); }}
              data-tip="Kompletní záloha: účty s hesly, API klíče, podpisy, loga i fotky">
              <Icon name="download" size={14} /> Záloha
            </button>
            <button className="toolbar-btn" disabled={busy === 'importCfg'} onClick={importCfg} data-tip="Obnovit vše ze souboru se zálohou">
              <Icon name="upload" size={14} /> Obnovit
            </button>
            <button className="icon-btn" data-tip="Zavřít nastavení" onClick={p.onClose}><Icon name="x" size={15} /></button>
          </div>
        </div>
        )}

        {backupBox && (
          <div className="backup-box">
            <div className="backup-title">
              <Icon name="ban" size={13} />
              {backupBox === 'export'
                ? 'Záloha obsahuje hesla k účtům i API klíče. Můžeš ji zamknout heslem (nepovinné, ale doporučené).'
                : 'Tahle záloha je zamčená — zadej heslo, kterým jsi ji vytvořil.'}
            </div>
            <div className="backup-row">
              <input
                type="password"
                autoFocus
                value={backupPass}
                onChange={e => setBackupPass(e.target.value)}
                placeholder={backupBox === 'export' ? 'Heslo k záloze (nech prázdné = bez hesla)' : 'Heslo k záloze'}
                onKeyDown={e => { if (e.key === 'Enter') (backupBox === 'export' ? exportCfg() : unlockImport()); }}
              />
              <button className="btn primary"
                disabled={busy === 'export' || busy === 'importCfg' || (backupBox === 'unlock' && !backupPass)}
                onClick={() => (backupBox === 'export' ? exportCfg() : unlockImport())}>
                {backupBox === 'export' ? 'Uložit zálohu' : 'Odemknout a obnovit'}
              </button>
              <button className="btn ghost" onClick={() => { setBackupBox(null); setBackupPass(''); }}>Zrušit</button>
            </div>
          </div>
        )}
        {!phone && (
        <div className="tabs">
          <button className={`tab ${tab === 'accounts' ? 'active' : ''}`} onClick={() => setTab('accounts')}>Účty a podpisy</button>
          <button className={`tab ${tab === 'persons' ? 'active' : ''}`} onClick={() => setTab('persons')}>Osoby</button>
          <button className={`tab ${tab === 'ai' ? 'active' : ''}`} onClick={() => setTab('ai')}>AI</button>
          <button className={`tab ${tab === 'knowledge' ? 'active' : ''}`} onClick={() => setTab('knowledge')}>Znalosti</button>
          <button className={`tab ${tab === 'rules' ? 'active' : ''}`} onClick={() => setTab('rules')}>Třídění</button>
          <button className={`tab ${tab === 'sync' ? 'active' : ''}`} onClick={() => setTab('sync')}>Sync</button>
          <button className={`tab ${tab === 'phone' ? 'active' : ''}`} onClick={() => setTab('phone')}>Telefon</button>
        </div>
        )}

        <div className={`modal-body ${phone && (tab === 'menu' || tab === 'tisk') ? 'ns-menu' : ''}`} key={phone ? `${tab}-${cast}` : 'vse'}>
          {phone && tab === 'menu' && (
            <>
              {SEKCE.map((blok, i) => (
                <div key={i} className="ns-blok">
                  {blok.filter(x => x.tab !== 'tisk' || jeIos()).map(x => (
                    <button key={x.nazev} className="ns-radek" onClick={() => { setTab(x.tab); if (x.cast) setCast(x.cast); }}>
                      <span className="ns-ikona"><Icon name={x.icon} size={18} /></span>
                      <span className="ns-text">{x.nazev}{x.popis && <small>{x.popis}</small>}</span>
                      <Icon name="chevRight" size={16} />
                    </button>
                  ))}
                </div>
              ))}
              <div className="ns-blok">
                <button className="ns-radek" disabled={busy === 'export'} onClick={() => { setBackupBox('export'); setBackupPass(''); }}>
                  <span className="ns-ikona"><Icon name="download" size={18} /></span>
                  <span className="ns-text">Zálohovat<small>Účty, hesla, klíče i obrázky do souboru</small></span>
                </button>
                <button className="ns-radek" disabled={busy === 'importCfg'} onClick={importCfg}>
                  <span className="ns-ikona"><Icon name="upload" size={18} /></span>
                  <span className="ns-text">Obnovit ze zálohy<small>I ze souboru vytvořeného na Macu</small></span>
                </button>
              </div>
              {version && <div className="ns-verze">Quentino App {version}</div>}
            </>
          )}
          {tab === 'tisk' && <TiskTelefonu />}

          {/* ===================== ÚČTY ===================== */}
          {tab === 'accounts' && !editing && (
            <>
              {p.accounts.map(a => (
                <div key={a.id} className="account-list-item">
                  <span className="account-dot" style={{ background: a.color }} />
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>{a.name}</div>
                    <div className="mail">{a.email} · {a.imapHost}</div>
                  </div>
                  <button className="btn ghost" onClick={() => openAccountEditor({ ...a, password: '' })}>Upravit</button>
                  <button className="btn danger" onClick={() => run('del', async () => {
                    if (confirm(`Smazat účet ${a.email} včetně lokálních dat?`)) {
                      await api.accounts.delete(a.id);
                      p.onAccountsChanged();
                    }
                  })}>Smazat</button>
                </div>
              ))}
              <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={() => openAccountEditor({ ...EMPTY_ACCOUNT })}>
                <Icon name="plus" size={14} /> Přidat účet
              </button>
            </>
          )}

          {tab === 'accounts' && editing && (
            <>
              <div className="field-grid">
                <div className="field"><label>Název (zobrazované jméno)</label>
                  <input value={editing.name} onChange={e => set({ name: e.target.value })} /></div>
                <div className="field"><label>E-mailová adresa</label>
                  <input value={editing.email} onChange={e => set({ email: e.target.value })} placeholder="info@quentino.cz" /></div>
                <div className="field"><label>IMAP server</label>
                  <input value={editing.imapHost} onChange={e => set({ imapHost: e.target.value })} placeholder="imap.hosting.cz" /></div>
                <div className="field"><label>IMAP port</label>
                  <input type="number" value={editing.imapPort} onChange={e => set({ imapPort: Number(e.target.value) })} /></div>
                <div className="field"><label>SMTP server</label>
                  <input value={editing.smtpHost} onChange={e => set({ smtpHost: e.target.value })} placeholder="smtp.hosting.cz" /></div>
                <div className="field"><label>SMTP port</label>
                  <input type="number" value={editing.smtpPort} onChange={e => set({ smtpPort: Number(e.target.value) })} /></div>
                <div className="field"><label>Přihlašovací jméno</label>
                  <input value={editing.username} onChange={e => set({ username: e.target.value })} /></div>
                <div className="field"><label>Heslo {editing.id ? '(prázdné = beze změny)' : ''}</label>
                  <input type="password" value={editing.password ?? ''} onChange={e => set({ password: e.target.value })} /></div>
              </div>
              <label className="check-row">
                <input type="checkbox" checked={editing.imapSecure} onChange={e => set({ imapSecure: e.target.checked })} />
                IMAP přes SSL/TLS (port 993)
              </label>
              <label className="check-row">
                <input type="checkbox" checked={editing.smtpSecure} onChange={e => set({ smtpSecure: e.target.checked })} />
                SMTP přes SSL/TLS (port 465; vypnuto = STARTTLS na 587)
              </label>

              {editing.sigConfig && (
                <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <label><Icon name="pen" size={13} /> Podpis značky</label>
                  <div className="desc">
                    Podpis se do e-mailu vkládá vždy v jazyce zprávy (CZ/SK/EN) — slogan i doména se
                    přepnou automaticky. Logo se vkládá přímo do zprávy a zachovává poměr stran.
                    Osoby s fotkou spravuješ v záložce „Osoby".
                  </div>
                  <div className="field" style={{ marginTop: 6 }}>
                    <label>Telefon (společný pro všechny jazyky)</label>
                    <input value={editing.sigConfig.phone} placeholder="+420 777 123 456"
                      onChange={e => setSig({ phone: e.target.value })} style={{ maxWidth: 260 }} />
                  </div>
                  {([
                    ['names', 'Jméno / značka podle jazyka', { cz: 'Quentino', sk: 'Quentino', en: 'Quentino' }],
                    ['emails', 'E-mail v podpisu podle jazyka', { cz: 'info@quentino.cz', sk: 'info@quentino.sk', en: 'info@wearquentino.com' }],
                    ['taglines', 'Slogan podle jazyka', { cz: 'S láskou zabaleno 💛', sk: 'S láskou zabalené 💛', en: 'Packed with love 💛' }],
                    ['webs', 'Web podle jazyka', { cz: 'quentino.cz', sk: 'quentino.sk', en: 'wearquentino.com' }]
                  ] as const).map(([key, label, ph]) => (
                    <div className="field" key={key}>
                      <label>{label}</label>
                      <div className="field-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                        {(['cz', 'sk', 'en'] as MailLang[]).map(l => (
                          <div className="field" key={l}><label>{l.toUpperCase()}</label>
                            <input value={editing.sigConfig![key][l]} placeholder={ph[l]}
                              onChange={e => setSig({ [key]: { ...editing.sigConfig![key], [l]: e.target.value } } as any)} /></div>
                        ))}
                      </div>
                    </div>
                  ))}
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                    <button className="btn ghost" disabled={busy === 'logo'} onClick={pickLogo}>
                      <Icon name="image" size={14} /> {editing.logoPath ? 'Změnit logo' : 'Nahrát logo'}
                    </button>
                    {logoPreview && <img className="sig-logo-preview" src={logoPreview} alt="logo" />}
                    {editing.logoPath && (
                      <button className="btn ghost" onClick={() => set({ logoPath: null })}>Odebrat logo</button>
                    )}
                  </div>
                  <div className="field" style={{ marginTop: 4 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Náhled podpisu
                      <span className="lang-switch">
                        {(['cz', 'sk', 'en'] as MailLang[]).map(l => (
                          <button key={l} className={`lang-btn ${sigPrevLang === l ? 'active' : ''}`}
                            onClick={() => setSigPrevLang(l)}>{l.toUpperCase()}</button>
                        ))}
                      </span>
                    </label>
                    <div className="signature-preview" style={{ maxHeight: 160 }}
                      dangerouslySetInnerHTML={{
                        __html: (() => {
                          let html = buildBrandSignature(editing.sigConfig!, sigPrevLang, editing.color, !!editing.logoPath);
                          if (logoPreview) html = html.replaceAll('cid:sig-logo', logoPreview);
                          else html = html.replace(/<img[^>]*cid:sig-logo[^>]*>/gi, '');
                          return html;
                        })()
                      }} />
                  </div>
                </div>
              )}
              <div className="field">
                <label>Barva účtu (použije se i v podpisu)</label>
                <input type="color" value={editing.color} onChange={e => set({ color: e.target.value })} style={{ width: 60, padding: 2, height: 32 }} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn ghost" disabled={busy === 'test'} onClick={testAccount}>
                  {busy === 'test' ? <span className="spinner-inline" /> : null} Otestovat připojení
                </button>
                <span style={{ flex: 1 }} />
                <button className="btn ghost" onClick={() => setEditing(null)}>Zpět</button>
                <button className="btn primary" disabled={busy === 'save'} onClick={saveAccount}>Uložit účet</button>
              </div>
            </>
          )}

          {/* ===================== OSOBY ===================== */}
          {tab === 'persons' && !editingPerson && (
            <>
              <div className="desc" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                Osoby se přidávají do podpisu e-mailu — kulatá fotka, jméno a pozice. Při psaní zprávy
                vybereš osobu v poli „Podepsán" a podpis lze před odesláním ještě upravit.
              </div>
              {persons.length === 0 && (
                <div className="empty-state" style={{ padding: '30px 20px' }}>
                  <div className="big"><Icon name="users" size={32} /></div>
                  Zatím žádné osoby
                </div>
              )}
              {persons.map(person => {
                const isDefault = settings?.defaultPersonId === person.id;
                return (
                  <div key={person.id} className="account-list-item">
                    <PersonAvatar person={person} />
                    <div className="grow">
                      <div style={{ fontWeight: 600 }}>
                        {person.name}
                        {isDefault && <span className="cat-chip cat-other" style={{ marginLeft: 8 }}>výchozí</span>}
                      </div>
                      <div className="mail">
                        {[person.positions.cz, person.positions.sk, person.positions.en].filter(Boolean).join(' / ') || '—'}
                      </div>
                    </div>
                    <button className="icon-btn" data-tip={isDefault ? 'Zrušit výchozí' : 'Nastavit jako výchozí pro nové maily a odpovědi'}
                      style={isDefault ? { color: 'var(--warn)' } : undefined}
                      onClick={() => setDefaultPerson(isDefault ? null : person.id)}>
                      <Icon name="star" size={15} filled={isDefault} />
                    </button>
                    <button className="btn ghost" onClick={() => setEditingPerson({ id: person.id, name: person.name, positions: { ...person.positions }, displayNames: { ...person.displayNames }, photoPath: person.photoPath })}>Upravit</button>
                    <button className="btn danger" onClick={() => run('delPerson', async () => setPersons(await api.persons.delete(person.id)))}>Smazat</button>
                  </div>
                );
              })}
              <button className="btn primary" style={{ alignSelf: 'flex-start' }}
                onClick={() => setEditingPerson({ name: '', positions: { cz: '', sk: '', en: '' }, displayNames: { cz: '', sk: '', en: '' }, photoPath: null })}>
                <Icon name="plus" size={14} /> Přidat osobu
              </button>
            </>
          )}

          {tab === 'persons' && editingPerson && (
            <>
              <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                {personPhotoPreview
                  ? <img src={personPhotoPreview} alt="" style={{ width: 72, height: 72, borderRadius: '50%', objectFit: 'cover' }} />
                  : <div style={{ width: 72, height: 72, borderRadius: '50%', background: 'var(--accent-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-dark)' }}><Icon name="user" size={28} /></div>}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <button className="btn ghost" onClick={() => run('photo', async () => {
                    const path = await api.files.pickImage();
                    if (path) setEditingPerson(x => x ? { ...x, photoPath: path } : x);
                  })}>
                    <Icon name="image" size={14} /> {editingPerson.photoPath ? 'Změnit fotku' : 'Nahrát fotku'}
                  </button>
                  {editingPerson.photoPath && (
                    <button className="btn ghost" onClick={() => setEditingPerson(x => x ? { ...x, photoPath: null } : x)}>Odebrat fotku</button>
                  )}
                </div>
              </div>
              <div className="field">
                <label>Jméno</label>
                <input value={editingPerson.name} onChange={e => setEditingPerson(x => x ? { ...x, name: e.target.value } : x)} placeholder="Patrik Tokoš" />
              </div>
              <div className="field">
                <label>Pozice (podle jazyka e-mailu se použije správná varianta)</label>
                <div className="field-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                  <div className="field"><label>🇨🇿 CZ</label>
                    <input value={editingPerson.positions.cz} placeholder="majitel"
                      onChange={e => setEditingPerson(x => x ? { ...x, positions: { ...x.positions, cz: e.target.value } } : x)} /></div>
                  <div className="field"><label>🇸🇰 SK</label>
                    <input value={editingPerson.positions.sk} placeholder="majiteľ"
                      onChange={e => setEditingPerson(x => x ? { ...x, positions: { ...x.positions, sk: e.target.value } } : x)} /></div>
                  <div className="field"><label>🇬🇧 EN</label>
                    <input value={editingPerson.positions.en} placeholder="owner"
                      onChange={e => setEditingPerson(x => x ? { ...x, positions: { ...x.positions, en: e.target.value } } : x)} /></div>
                </div>
                <div className="desc">Prázdná varianta = použije se česká. Fotka se do e-mailu vkládá přímo (CID) a zobrazí se kulatá — doporučujeme čtvercový výřez.</div>
              </div>
              <div className="field">
                <label>Zobrazované jméno odesílatele (co příjemce uvidí jako „Od")</label>
                <div className="field-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                  {(() => {
                    const first = editingPerson.name.split(' ')[0] || 'Petra';
                    const ph = { cz: `${first} z Quentino`, sk: `${first} z Quentino`, en: `${first} from Quentino` };
                    return (['cz', 'sk', 'en'] as const).map(l => (
                      <div className="field" key={l}><label>{l.toUpperCase()}</label>
                        <input value={editingPerson.displayNames[l]} placeholder={ph[l]}
                          onChange={e => setEditingPerson(x => x ? { ...x, displayNames: { ...x.displayNames, [l]: e.target.value } } : x)} /></div>
                    ));
                  })()}
                </div>
                <div className="desc">Prázdné = doplní se automaticky „Jméno z/from Značka" podle jazyka mailu.</div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn ghost" onClick={() => setEditingPerson(null)}>Zpět</button>
                <button className="btn primary" disabled={busy === 'savePerson'} onClick={savePerson}>Uložit osobu</button>
              </div>
            </>
          )}

          {/* ===================== AI ===================== */}
          {tab === 'ai' && settings && (
            <>
              {je('ai') && (<>
              <div className="field">
                <label>Anthropic API klíč {settings.hasApiKey ? '· nastaven ✓' : '· nenastaven'}</label>
                <input
                  type="password"
                  value={apiKeyInput}
                  onChange={e => setApiKeyInput(e.target.value)}
                  placeholder={settings.hasApiKey ? '••••••••  (vyplň jen pro změnu)' : 'sk-ant-…'}
                />
                <div className="desc">Klíč získáš na console.anthropic.com. Ukládá se šifrovaně v systémové keychain.</div>
              </div>
              {aiUsage && (
                <div className="usage-box">
                  <b>Spotřeba AI tento měsíc ({aiUsage.month})</b><br />
                  {aiUsage.calls} volání · {(aiUsage.inputTokens / 1000).toFixed(0)}k vstupních + {(aiUsage.outputTokens / 1000).toFixed(0)}k výstupních tokenů
                  · odhad nákladů <b>~${aiUsage.estUsd.toFixed(2)}</b>
                  <div className="desc" style={{ marginTop: 4 }}>
                    Zůstatek kreditu Anthropic bohužel nelze přes API zjistit (běžný klíč to neumožňuje) —
                    počítáme proto spotřebu lokálně dle ceníku modelů.{' '}
                    <button style={{ color: 'var(--accent-dark)', fontWeight: 600 }}
                      onClick={() => api.shell.openUrl('https://console.anthropic.com/settings/billing')}>
                      Zobrazit kredit v konzoli →
                    </button>
                  </div>
                </div>
              )}
              </>)}
              {/*
                * Google Analytics (napřímo přes Google, nebo Sequel). Je to jediné místo, kde
                * aplikace sáhne po číslech mimo vlastní feed — návštěvnost
                * a konverzní poměr z objednávek nevykoukáš.
                */}
              {je('analytika') && <Ga4Box />}
              {je('ai') && (<>
              <div className="field">
                <label>Znění značky (brand prompt)</label>
                <textarea rows={6} value={settings.brandPrompt}
                  onChange={e => setSettings(s => s ? { ...s, brandPrompt: e.target.value } : s)} />
                <div className="desc">Tímto stylem se řídí všechny AI generované a vylepšované e-maily. Obsahuje i kontext e-shopu (zasíláme, nevymýšlet fakta).</div>
              </div>
              <div className="field">
                <label>Kontaktní údaje firmy (AI je použije v odpovědích)</label>
                <textarea rows={3} value={settings.contactInfo}
                  placeholder={'Quentino s.r.o.\ninfo@quentino.cz · +420 …\nDoručení: Zásilkovna, PPL — odesíláme do 2 pracovních dnů'}
                  onChange={e => setSettings(s => s ? { ...s, contactInfo: e.target.value } : s)} />
              </div>
              <label className="check-row">
                <input type="checkbox" checked={settings.autoSummarize}
                  onChange={e => setSettings(s => s ? { ...s, autoSummarize: e.target.checked } : s)} />
                Automaticky shrnovat nové nepřečtené zprávy
              </label>
              <div className="field">
                <label>Vždy automaticky shrnout při načtení ze serveru — kategorie:</label>
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                  {(Object.keys(CATEGORY_LABELS) as Category[]).map(c => (
                    <label key={c} className="check-row">
                      <input type="checkbox" checked={settings.autoSummarizeCategories.includes(c)}
                        onChange={() => toggleSummarizeCat(c)} />
                      {CATEGORY_LABELS[c]}
                    </label>
                  ))}
                </div>
                <div className="desc">U vybraných kategorií se tělo zprávy stáhne a shrne hned po synchronizaci.</div>
              </div>
              <label className="check-row">
                <input type="checkbox" checked={settings.autoCategorize}
                  onChange={e => setSettings(s => s ? { ...s, autoCategorize: e.target.checked } : s)} />
                Automaticky třídit doručenou poštu (objednávky / lidé / firmy)
              </label>
              </>)}
              {je('vzhled') && (<>
              <label className="check-row">
                <input type="checkbox" checked={settings.loadRemoteImages}
                  onChange={e => setSettings(s => s ? { ...s, loadRemoteImages: e.target.checked } : s)} />
                Vždy načítat vzdálené obrázky v e-mailech (méně soukromí)
              </label>
              </>)}
              {!phone && (<>
              <label className="check-row">
                <input type="checkbox" checked={settings.notifyNewMail}
                  onChange={e => setSettings(s => s ? { ...s, notifyNewMail: e.target.checked } : s)} />
                Upozornit systémovou notifikací na novou zprávu
              </label>
              <div className="desc">
                Aplikace drží se serverem otevřené spojení, takže nová pošta dorazí hned,
                bez čekání na synchronizaci. Upozornění se neukáže, když je okno v popředí.
              </div>
              </>)}
              {/*
                * Modely pro všechny úlohy na jednom místě, se seznamem od
                * poskytovatelů a nabídkou novějších verzí (Patrik, 18. 12.).
                */}
              {je('ai') && (<>
              <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <label>Modely AI</label>
                <ModelyAi />
              </div>
              </>)}
              {je('vzhled') && (<>
              <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <label>Vzhled aplikace</label>
                <div className="lang-switch" style={{ alignSelf: 'flex-start' }}>
                  <button className={`lang-btn ${settings.theme === 'light' ? 'active' : ''}`}
                    onClick={() => run('theme', async () => {
                      await api.settings.save({ theme: 'light' });
                      setSettings(s => s ? { ...s, theme: 'light' } : s);
                      p.onSettingsChanged();
                    })}><Icon name="sun" size={13} /> Světlý</button>
                  <button className={`lang-btn ${settings.theme === 'dark' ? 'active' : ''}`}
                    onClick={() => run('theme', async () => {
                      await api.settings.save({ theme: 'dark' });
                      setSettings(s => s ? { ...s, theme: 'dark' } : s);
                      p.onSettingsChanged();
                    })}><Icon name="moon" size={13} /> Tmavý</button>
                </div>
              </div>
              </>)}
              {je('eshop') && upgates && (
                <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <label><Icon name="bag" size={13} /> Upgates API (objednávky zákazníků)</label>
                  <div className="desc">
                    Po vyplnění AI uvidí u odpovědí reálné objednávky zákazníka (stav, tracking, položky)
                    a u zprávy přibude tlačítko „Objednávky". Přístup vytvoříš v administraci e-shopu:
                    Doplňky → API (doporučujeme práva jen pro čtení objednávek). Dokud údaje nevyplníš, funkce je neaktivní.
                  </div>
                  <div className="field-grid" style={{ marginTop: 6 }}>
                    <div className="field"><label>URL API</label>
                      <input value={upgates.url} placeholder="https://eshop.admin.sX.upgates.com"
                        onChange={e => setUpgates(u => u ? { ...u, url: e.target.value } : u)} /></div>
                    <div className="field"><label>Login API uživatele</label>
                      <input value={upgates.login}
                        onChange={e => setUpgates(u => u ? { ...u, login: e.target.value } : u)} /></div>
                  </div>
                  <div className="field">
                    <label>API klíč {upgates.hasKey ? '· uložen ✓' : '· nenastaven'}</label>
                    <input type="password" value={upgatesKeyInput}
                      placeholder={upgates.hasKey ? '••••••••  (vyplň jen pro změnu)' : 'klíč z administrace'}
                      onChange={e => setUpgatesKeyInput(e.target.value)} />
                  </div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button className="btn primary" disabled={busy === 'upgSave'}
                      onClick={() => run('upgSave', async () => {
                        const saved = await api.upgates.saveConfig({
                          url: upgates.url,
                          login: upgates.login,
                          ...(upgatesKeyInput ? { apiKey: upgatesKeyInput } : {})
                        });
                        setUpgates(saved);
                        setUpgatesKeyInput('');
                        toast('Upgates API uloženo.');
                      })}>Uložit</button>
                    <button className="btn ghost" disabled={busy === 'upgTest'}
                      onClick={() => run('upgTest', async () => toast(await api.upgates.test()))}>
                      {busy === 'upgTest' ? <span className="spinner-inline" /> : null} Otestovat připojení
                    </button>
                  </div>
                </div>
              )}

              {je('eshop') && <OrderFeedsField />}

              {je('doprava') && <ShorthandField />}

              {je('doprava') && <ShippingField />}

              {je('eshop') && (<>
              <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <label><Icon name="settings" size={13} /> Odkaz na objednávku v administraci</label>
                <input value={settings.adminOrderRef} placeholder="023702:1185"
                  onChange={e => setSettings(s => s ? { ...s, adminOrderRef: e.target.value } : s)} />
                <div className="desc">
                  Adresa objednávky v administraci nese vnitřní ID, ne číslo objednávky
                  (<code>…/orders/edit-order/default/<b>1185</b>/</code> pro objednávku 023702). Obě řady rostou
                  po jedné, takže z jedné známé dvojice <b>číslo objednávky : ID</b> se dopočítají ostatní.
                  Otevři v administraci libovolnou objednávku a opiš obě čísla sem. Je-li nastavené Upgates API,
                  má přednost přesné ID z něj a tohle se nepoužije.
                </div>
              </div>

              <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <label><Icon name="image" size={13} /> Logo na dárkové poukazy</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input value={settings.voucherLogo} placeholder="zatím nevybráno — poukaz použije název značky"
                    onChange={e => setSettings(s => s ? { ...s, voucherLogo: e.target.value } : s)} />
                  <button className="btn ghost" style={{ flexShrink: 0 }}
                    onClick={() => api.files.pickImage().then(f => {
                      if (f) setSettings(s => s ? { ...s, voucherLogo: f } : s);
                    })}>Vybrat…</button>
                  {settings.voucherLogo && (
                    <button className="btn ghost" style={{ flexShrink: 0 }}
                      onClick={() => setSettings(s => s ? { ...s, voucherLogo: '' } : s)}>Zrušit</button>
                  )}
                </div>
                <div className="desc">
                  PNG nebo SVG na světlé pozadí. Sází se do pravého horního rohu poukazu;
                  bez loga se použije název značky vysazený písmem.
                </div>
              </div>

              <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                <label><Icon name="bag" size={13} /> Produktový feed (XML)</label>
                <input value={settings.productFeedUrl}
                  onChange={e => setSettings(s => s ? { ...s, productFeedUrl: e.target.value } : s)} />
                <div className="desc">
                  {feed
                    ? `V katalogu ${feed.count} produktů · naposledy aktualizováno ${feed.lastSync ? new Date(feed.lastSync).toLocaleString('cs-CZ') : 'nikdy'}. Aktualizuje se automaticky každý den.`
                    : 'Katalog produktů pro vkládání do e-mailů (CZ/SK/EN odkazy, obrázky, ceny).'}
                </div>
                <button className="btn ghost" style={{ alignSelf: 'flex-start' }} disabled={busy === 'feed'}
                  onClick={() => run('feed', async () => {
                    await api.settings.save({ productFeedUrl: settings.productFeedUrl });
                    const st = await api.products.refresh();
                    setFeed(st);
                    toast(`Feed aktualizován — ${st.count} produktů.`);
                  })}>
                  {busy === 'feed' ? <span className="spinner-inline" /> : <Icon name="refresh" size={14} />} Aktualizovat feed teď
                </button>
              </div>

              <div className="field">
                <label><Icon name="layers" size={13} /> Rychlý feed se zásobami (XML)</label>
                <input value={settings.stockFeedUrl}
                  placeholder="https://…/export-small-products-….xml"
                  onChange={e => setSettings(s => s ? { ...s, stockFeedUrl: e.target.value } : s)} />
                <div className="desc">
                  {/* Proč dva feedy: velký zná obrázky a popisy, ale je z včerejška.
                      Malý zná jen kódy, ceny a zásoby — zato je z posledních dvou hodin. */}
                  Malý export jen s kódy, dostupností, cenami a variantami. Velký katalog se
                  obnovuje jednou denně, tenhle po dvou hodinách — skladová množství v Katalogu
                  a při naskladňování se berou z něj.
                </div>
                <button className="btn ghost" style={{ alignSelf: 'flex-start' }} disabled={busy === 'stock'}
                  onClick={() => run('stock', async () => {
                    await api.settings.save({ stockFeedUrl: settings.stockFeedUrl });
                    const out = await api.catalog.refreshStock();
                    toast(`Zásoby aktuální — ${out.products} produktů, ${out.variants} variant.`);
                  })}>
                  {busy === 'stock' ? <span className="spinner-inline" /> : <Icon name="refresh" size={14} />} Stáhnout zásoby teď
                </button>
              </div>
              <div className="field">
                <label><Icon name="folder" size={13} /> Export kategorií (XML)</label>
                <input value={settings.categoryFeedUrl}
                  placeholder="https://…/export-categories-….xml"
                  onChange={e => setSettings(s => s ? { ...s, categoryFeedUrl: e.target.value } : s)} />
                <div className="desc">
                  {/* Produktový feed nese u produktu jen názvy kategorií. Do importu
                      se ale kategorie zapisují kódem a je potřeba vědět, co je pod čím —
                      a jestli je to vůbec kategorie na zboží, nebo stránka v menu. */}
                  Strom kategorií pro zařazení nového produktu. Bez něj se nový produkt
                  nedá zařadit — v produktovém feedu jsou jen názvy, importovat se musí kódem.
                </div>
                <button className="btn ghost" style={{ alignSelf: 'flex-start' }} disabled={busy === 'cats'}
                  onClick={() => run('cats', async () => {
                    await api.settings.save({ categoryFeedUrl: settings.categoryFeedUrl });
                    const tree = await api.newProduct.categories(true);
                    const shop = tree.items.filter(one => one.holdsProducts).length;
                    toast(`Načteno ${tree.items.length} kategorií, z toho ${shop} se zbožím.`);
                  })}>
                  {busy === 'cats' ? <span className="spinner-inline" /> : <Icon name="refresh" size={14} />} Načíst kategorie teď
                </button>
              </div>
              </>)}
              {(!phone || cast === 'ai' || cast === 'eshop' || cast === 'vzhled') && (
                <button className="btn primary" style={{ alignSelf: 'flex-start' }} disabled={busy === 'saveAi'} onClick={saveAi}>
                  {phone ? 'Uložit' : 'Uložit nastavení AI'}
                </button>
              )}
            </>
          )}

          {/* ===================== ZNALOSTI ===================== */}
          {tab === 'knowledge' && !editingDoc && (
            <>
              <div className="desc" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                Nahraj obchodní podmínky, reklamační řád, ceník dopravy, FAQ… AI z nich čerpá fakta
                při návrzích odpovědí — díky tomu odpovídá přesně podle vašich pravidel a nic si nevymýšlí.
              </div>
              {knowledge.length === 0 && (
                <div className="empty-state" style={{ padding: '30px 20px' }}>
                  <div className="big"><Icon name="book" size={32} /></div>
                  Zatím žádné dokumenty
                </div>
              )}
              {knowledge.map(doc => (
                <div key={doc.id} className="account-list-item">
                  <Icon name="fileText" size={18} style={{ color: 'var(--text-2)' }} />
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>{doc.title}</div>
                    <div className="mail">{doc.content.slice(0, 90)}…</div>
                  </div>
                  <button className="btn ghost" onClick={() => setEditingDoc({ id: doc.id, title: doc.title, content: doc.content })}>Upravit</button>
                  <button className="btn danger" onClick={() => run('delDoc', async () => setKnowledge(await api.knowledge.delete(doc.id)))}>Smazat</button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn primary" onClick={() => setEditingDoc({ title: '', content: '' })}>
                  <Icon name="plus" size={14} /> Nový dokument
                </button>
                <button className="btn ghost" disabled={busy === 'import'} onClick={importDoc}>
                  <Icon name="upload" size={14} /> Importovat soubor (.txt, .md)
                </button>
              </div>
            </>
          )}

          {tab === 'knowledge' && editingDoc && (
            <>
              <div className="field">
                <label>Název (např. „Reklamační řád")</label>
                <input value={editingDoc.title} onChange={e => setEditingDoc(d => d ? { ...d, title: e.target.value } : d)} />
              </div>
              <div className="field">
                <label>Obsah</label>
                <textarea rows={14} value={editingDoc.content}
                  onChange={e => setEditingDoc(d => d ? { ...d, content: e.target.value } : d)} />
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn ghost" onClick={() => setEditingDoc(null)}>Zpět</button>
                <button className="btn primary" disabled={busy === 'saveDoc'} onClick={saveDoc}>Uložit dokument</button>
              </div>
            </>
          )}

          {/* ===================== SYNC ===================== */}
          {/*
            * Aktualizace se kreslí i bez načteného nastavení synchronizace.
            * Dřív byla celá záložka schovaná za `syncCfg` a u někoho, kdo
            * sdílenou složku nepoužívá, by se k aktualizacím vůbec nedostal.
            */}
          {tab === 'sync' && (
            <>
              {syncCfg && (
            <>
              <div className="desc" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                Synchronizace mezi zařízeními (např. Mac + Windows) přes sdílenou složku — vyber složku,
                kterou ti synchronizuje Dropbox, OneDrive, Google Drive, Syncthing nebo NAS, a na druhém
                zařízení nastav tu samou. Přenáší se: nastavení AI, brand prompt, znalosti, osoby (včetně fotek),
                pravidla třídění, kontakty našeptávače, <b>plánované a rozdělané příspěvky</b> na
                sociální sítě (záměr a texty, ne fotky — ty zůstávají na tom zařízení, kde vznikly)
                a <b>lokální archiv včetně příloh</b>.
                U nastavení vyhrává novější změna, archiv a kontakty se slučují — nikdy se nic neztratí.
                Přenáší se i <b>všechno ostatní nastavení</b> (feedy, Upgates, úložiště, Analytics, Reklamy…)
                a <b>e-mailové účty</b>. Hesla a klíče jdou jen přes šifrovaný trezor níž.
              </div>
              <VaultCard />
              <label className="check-row">
                <input type="checkbox" checked={syncCfg.enabled}
                  onChange={e => run('syncSave', async () => setSyncCfg(await api.appsync.save({ enabled: e.target.checked })))} />
                Zapnout synchronizaci (běží automaticky každou minutu)
              </label>
              <div className="field">
                <label>Synchronizační složka</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input readOnly value={syncCfg.folder ?? ''} placeholder="— nevybráno —" style={{ flex: 1 }} />
                  <button className="btn ghost" onClick={() => run('syncFolder', async () => {
                    const folder = await api.appsync.pickFolder();
                    if (folder) setSyncCfg(await api.appsync.save({ folder }));
                  })}>
                    <Icon name="folder" size={14} /> Vybrat
                  </button>
                </div>
                <div className="desc">Doporučení: vytvoř si v cloudové složce podsložku, např. „QuentinoMail-sync".</div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button className="btn primary" disabled={busy === 'syncNow' || !syncCfg.enabled || !syncCfg.folder}
                  onClick={() => run('syncNow', async () => {
                    const res = await api.appsync.run();
                    toast(`Synchronizace: ${res}`);
                    setSyncCfg(await api.appsync.get());
                  })}>
                  {busy === 'syncNow' ? <span className="spinner-inline" /> : <Icon name="refresh" size={14} />} Synchronizovat teď
                </button>
                {syncCfg.lastRun && (
                  <span style={{ fontSize: 12, color: 'var(--text-3)' }}>
                    Naposledy {new Date(syncCfg.lastRun).toLocaleString('cs-CZ')} · {syncCfg.lastResult}
                  </span>
                )}
              </div>

            </>
              )}

              {/*
                * Aktualizace aplikace. Je to sousední téma — taky „co přijde
                * odjinud a co se s tím udělá" — a vlastní záložka kvůli třem
                * tlačítkům by v nastavení jen přibyla.
                */}
              {!phone && (<>
                <h4 style={{ margin: '18px 0 6px' }}>Záloha dat ze Supabase</h4>
                <SupabaseZaloha />
              </>)}

              <h4 style={{ margin: '18px 0 6px' }}>Aktualizace aplikace</h4>
              <UpdateCard />

              {/* Výběr souborů z počítače: kde začne (Patrik, 26. 12.: „otevírat picker třeba na plochu") */}
              {typeof (window as any).api?.pathFor === 'function' && (<>
                <h4 style={{ margin: '18px 0 6px' }}>Výběr souborů z počítače</h4>
                <VyberSouboruNastaveni />
              </>)}

              {/*
                * Kde jsou uložená hesla. Patří to k aktualizacím, protože
                * právě ty ten problém dělají: macOS váže přístup ke klíčence
                * na podpis aplikace a bez certifikátu od Apple je podpis po
                * každém sestavení jiný — systém proto po každé aktualizaci
                * považuje aplikaci za cizí a ptá se na heslo.
                */}
              {!phone && (<>
                <h4 style={{ margin: '18px 0 6px' }}>Uložená hesla</h4>
                <SecureCard />
              </>)}
            </>
          )}

          {/* ===================== TELEFON ===================== */}
          {tab === 'phone' && settings && (
            <>
              <HlidacCard toast={toast} ntfy={settings.hlidacNtfy} onNtfy={on => saveNotify({ hlidacNtfy: on })} />

              <h4 style={{ marginTop: 18 }}>Co hlásit a kudy</h4>
              <div className="desc" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                Dokud nechodí push přímo do aplikace, doručuje upozornění <b>ntfy</b>:
                na telefon si nainstaluješ aplikaci <b>ntfy</b> z App Storu, přihlásíš ji
                k tématu níž a od té chvíle ti chodí upozornění z ní.
                Ven jde <b>odesílatel a předmět</b>, ne text zprávy; u nové objednávky
                částka, zboží, doprava, platba a jméno s iniciálou. Klepnutí na
                upozornění otevře v aplikaci rovnou tu zprávu nebo konverzaci.
              </div>

              <label className="check-row">
                <input type="checkbox" checked={settings.notifyPhone}
                  onChange={e => saveNotify({ notifyPhone: e.target.checked })} />
                Posílat upozornění na telefon
              </label>

              {/*
                * Živé propojení. Je to jiná věc než upozornění — nejde
                * o hlášku, ale o rozdělanou práci — proto má vlastní kanál
                * i vlastní vypínač, i když obojí sedí na téhle záložce.
                */}
              <h4 style={{ marginTop: 18 }}>Naskladnění a balení živě</h4>
              <div className="desc" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                Co se naskladní nebo odškrtne na telefonu, se objeví na počítači do vteřiny —
                a naopak. Jede to přes <b>Supabase</b>, který už je napojený kvůli chatu, a to
                způsobem, kdy se <b>nic neukládá do databáze</b>: zpráva se doručí tomu, kdo
                zrovna poslouchá, a tím končí. Není tedy co uklízet ani co přeplnit.
                Sdílená složka funguje dál a zůstává tím, co platí — tohle je jen rychlejší
                cesta. Na počítači nic nevyskočí přes rozdělanou práci: dole se ukáže proužek
                a okno se otevře, teprve když na něj klepneš.
              </div>

              <label className="check-row">
                <input type="checkbox" checked={live.enabled}
                  onChange={e => api.live.save({ enabled: e.target.checked }).then(setLive)} />
                Propojit telefon a počítač živě
              </label>

              <div className="field">
                <label>Kanál (chová se jako heslo — stejný zadej i v telefonu)</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input value={live.channel} spellCheck={false}
                    placeholder="— zatím žádný —" className="mono" style={{ flex: 1 }}
                    onChange={e => api.live.save({ channel: e.target.value }).then(setLive)} />
                  <button className="btn ghost" onClick={() => run('liveChannel', async () => {
                    const channel = await api.live.newChannel();
                    setLive(await api.live.save({ channel }));
                    toast('Kanál vygenerován a uložen.');
                  })}>
                    <Icon name="refresh" size={14} /> Vygenerovat
                  </button>
                </div>
                <div className="desc">
                  {live.enabled
                    ? live.connected
                      ? '✓ Propojeno — počítač poslouchá.'
                      : (live.error ?? 'Připojuji…')
                    : 'Vypnuto — naskladnění putuje jen sdílenou složkou.'}
                </div>
              </div>

              <div className="field">
                <label>Téma (chová se jako heslo — kdo ho zná, čte i posílá)</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input value={settings.notifyTopic} spellCheck={false}
                    placeholder="— zatím žádné —" className="mono" style={{ flex: 1 }}
                    onChange={e => saveNotify({ notifyTopic: e.target.value })} />
                  <button className="btn ghost" onClick={() => run('topic', async () => {
                    const topic = await api.notify.topic();
                    saveNotify({ notifyTopic: topic });
                    setChatSql(null);
                    toast('Téma vygenerováno a uloženo.');
                  })}>
                    <Icon name="refresh" size={14} /> Vygenerovat
                  </button>
                </div>
                {settings.notifyTopic && (
                  <div className="desc">
                    V aplikaci ntfy dej <b>Subscribe to topic</b> a zadej{' '}
                    <code>{settings.notifyTopic}</code>
                    {settings.notifyServer ? ` (server ${settings.notifyServer})` : ''}.
                  </div>
                )}
              </div>

              <div className="field">
                <label>Server</label>
                <input value={settings.notifyServer} spellCheck={false} placeholder="https://ntfy.sh"
                  onChange={e => saveNotify({ notifyServer: e.target.value })} />
                <div className="desc">
                  Prázdné = veřejný ntfy.sh. Vlastní server má smysl, když nechceš, aby
                  jména a předměty procházela cizí službou — aplikace ntfy si vlastní server
                  přidat umí.
                </div>
              </div>

              <label className="check-row">
                <input type="checkbox" checked={settings.notifyPhoneMail}
                  onChange={e => saveNotify({ notifyPhoneMail: e.target.checked })} />
                Nová pošta
              </label>
              <label className="check-row">
                <input type="checkbox" checked={settings.notifyPhoneOrder}
                  onChange={e => saveNotify({ notifyPhoneOrder: e.target.checked })} />
                Nová objednávka zvlášť — částka, zboží, doprava a platba
              </label>
              <label className="check-row">
                <input type="checkbox" checked={settings.notifyPhoneChat}
                  onChange={e => saveNotify({ notifyPhoneChat: e.target.checked })} />
                Nová zpráva v chatu
              </label>
              <div className="desc">
                Pošta se hlásí odsud — aplikace drží se serverem otevřené spojení, takže
                upozornění odejde ve chvíli, kdy zpráva dorazí. Když je počítač vypnutý,
                zkusí to telefon sám na pozadí, ale systém ho pustí jen párkrát denně.
                Chat je na tom líp: umí se ozvat přímo ze Supabase, viz níž.
                Když Supabase (chat, texty na webu, kabina) neodpovídá déle než 5 minut,
                přijde upozornění s odkazem na restart projektu — a další, až zase běží.
              </div>

              {/*
                * Jedno upozornění, nebo připomínání?
                *
                * Zpráva přijde ve chvíli, kdy je člověk u jiné práce, a druhá
                * už nepřijde — zákazník pak čeká do večera. Opakování hlídá
                * počítač: spoušť v databázi se spustí jen při nové zprávě
                * a telefon na pozadí budit spolehlivě nejde.
                */}
              {settings.notifyPhoneChat && (
                <div className="notify-chat">
                  <div className="ig-seg">
                    <button className={settings.notifyChatMode !== 'repeat' ? 'active' : ''}
                      onClick={() => saveNotify({ notifyChatMode: 'once' })}>
                      Jednou při zprávě
                    </button>
                    <button className={settings.notifyChatMode === 'repeat' ? 'active' : ''}
                      onClick={() => saveNotify({ notifyChatMode: 'repeat' })}>
                      Připomínat, dokud neodpovím
                    </button>
                  </div>
                  {settings.notifyChatMode === 'repeat' && (
                    <label className="notify-chat-kazdych">
                      Připomínat každých
                      <input type="number" min={1} max={240} value={settings.notifyChatEvery}
                        onChange={e => saveNotify({ notifyChatEvery: Number(e.target.value) || 15 })} />
                      minut, dokud zákazník čeká na odpověď
                    </label>
                  )}
                  <div className="desc">
                    {settings.notifyChatMode === 'repeat'
                      ? 'Připomínku posílá počítač, takže funguje, dokud je zapnutý. Zhasne, jakmile odpovíš nebo rozhovor uzavřeš — ne tím, že si zprávu přečteš.'
                      : 'Přijde jedno upozornění ve chvíli, kdy zákazník napíše.'}
                  </div>
                </div>
              )}

              <label className="check-row">
                <input type="checkbox" checked={settings.notifyPhoneLocal}
                  onChange={e => saveNotify({ notifyPhoneLocal: e.target.checked })} />
                Upozornit i z aplikace v telefonu, když si poštu najde sama
              </label>
              <div className="desc">
                Přijde ze správné aplikace a nic neprojde cizí službou. Když je zároveň
                zapnutý počítač, může upozornění na tutéž zprávu přijít dvakrát — telefon
                nemá jak zjistit, že to počítač už ohlásil.
              </div>

              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <button className="btn ghost" disabled={busy === 'notifyTest' || !settings.notifyTopic}
                  onClick={() => run('notifyTest', async () => {
                    const out = await api.notify.test(settings.notifyServer, settings.notifyTopic);
                    if (out.ok) toast('Odesláno — mrkni na telefon.');
                    else toast(out.error || 'Nepovedlo se', 'error');
                  })}>
                  {busy === 'notifyTest' ? <span className="spinner-inline" /> : <Icon name="phone" size={14} />}
                  {' '}Zkusit ntfy
                </button>
                <button className="btn ghost" disabled={!settings.notifyTopic || !!settings.hlidacUrl}
                  title={settings.hlidacUrl ? 'Chat už hlásí hlídač' : undefined}
                  onClick={() => run('chatSql', async () => {
                    setChatSql(await api.notify.chatSql(settings.notifyServer, settings.notifyTopic));
                  })}>
                  <Icon name="chat" size={14} /> Nastavení chatu v Supabase
                </button>
              </div>

              {chatSql && (
                <div className="field" style={{ marginTop: 12 }}>
                  <label>SQL pro Supabase</label>
                  <div className="desc">
                    Chat nemá kdo hlídat, když je počítač vypnutý — Supabase ale umí zavolat
                    adresu sám, jakmile přibude zpráva. Vlož tohle do <b>SQL Editoru</b> projektu
                    a spusť. Stačí jednou.
                  </div>
                  <textarea readOnly value={chatSql} spellCheck={false} rows={12}
                    className="mono" style={{ fontSize: 11.5 }} />
                  <button className="btn ghost" style={{ marginTop: 8, alignSelf: 'flex-start' }}
                    onClick={async () => {
                      await navigator.clipboard.writeText(chatSql);
                      setSqlCopied(true);
                      setTimeout(() => setSqlCopied(false), 1800);
                    }}>
                    <Icon name={sqlCopied ? 'check' : 'copy'} size={14} />
                    {' '}{sqlCopied ? 'Zkopírováno' : 'Kopírovat'}
                  </button>
                </div>
              )}
            </>
          )}

          {/* ===================== TŘÍDĚNÍ ===================== */}
          {tab === 'rules' && settings && (
            <>
              <div className="desc" style={{ fontSize: 12.5, color: 'var(--text-2)' }}>
                Pravidla se vyhodnocují před AI klasifikací — jsou okamžitá a zdarma. Co pravidla nezachytí, roztřídí AI podle kontextu.
              </div>
              {settings.categoryRules.map((r, i) => (
                <div key={i} className="compose-row">
                  <select value={r.field} onChange={e => updateRule(i, { field: e.target.value as 'from' | 'subject' })}>
                    <option value="subject">Předmět</option>
                    <option value="from">Odesílatel</option>
                  </select>
                  <span style={{ color: 'var(--text-3)', fontSize: 12 }}>obsahuje</span>
                  <input value={r.contains} onChange={e => updateRule(i, { contains: e.target.value })} />
                  <span style={{ color: 'var(--text-3)', fontSize: 12 }}>→</span>
                  <select value={r.category} onChange={e => updateRule(i, { category: e.target.value as Category })}>
                    {(Object.keys(CATEGORY_LABELS) as Category[]).map(c => (
                      <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                    ))}
                  </select>
                  <button className="icon-btn" data-tip="Odebrat pravidlo" onClick={() =>
                    setSettings(s => s ? { ...s, categoryRules: s.categoryRules.filter((_, j) => j !== i) } : s)
                  }><Icon name="x" size={13} /></button>
                </div>
              ))}
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn ghost" onClick={() =>
                  setSettings(s => s ? { ...s, categoryRules: [...s.categoryRules, { field: 'subject', contains: '', category: 'orders' }] } : s)
                }><Icon name="plus" size={14} /> Přidat pravidlo</button>
                <button className="btn primary" disabled={busy === 'saveRules'} onClick={saveRules}>Uložit pravidla</button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}


/**
 * Feedy objednávek z e-shopu.
 *
 * Proč zvlášť a ne přes API: export je obyčejná adresa, kterou si člověk
 * v administraci vyklikne za minutu, a stáhne se celý naráz. API by na
 * tisíce objednávek znamenalo tisíce dotazů.
 *
 * Feedy jsou dva druhy a doplňují se — malý s posledními 24 hodinami se
 * obnovuje po pár minutách, velké s celou historií jednou denně.
 *
 * Adresa nese tajný klíč, proto se po uložení ukazuje jen její konec.
 */
function OrderFeedsField() {
  const toast = useToast();
  const [feeds, setFeeds] = useState<OrderFeedStatus[]>([]);
  const [stats, setStats] = useState<OrderStats | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(() => {
    api.orders.feeds().then(data => { setFeeds(data.feeds); setStats(data.stats); }).catch(() => {});
  }, []);
  useEffect(load, [load]);

  /**
   * Adresy se vkládají hromadně, řádek po řádku, ve tvaru „popis <adresa>".
   * Je to rychlejší než klikat čtyři formuláře a hlavně to odpovídá tomu, jak
   * si je člověk vypíše z administrace.
   */
  const save = async () => {
    const parsed = draft.split('\n').map(line => line.trim()).filter(Boolean).map((line, index) => {
      const match = line.match(/^(.*?)\s*(https?:\/\/\S+)$/);
      const url = match ? match[2] : line;
      const label = (match?.[1] ?? '').trim() || `Feed ${index + 1}`;
      // „posledních 24 h" se pozná z popisu — jen ten se vyplatí tahat často
      const recent = /24\s*h|posledn/i.test(label);
      return {
        id: `feed${index + 1}`, label, url,
        market: '', everyMinutes: recent ? 5 : 720, recent, enabled: true
      } as OrderFeed;
    });
    if (parsed.length === 0) { toast('Vlož aspoň jednu adresu feedu.', 'error'); return; }
    setBusy('save');
    try {
      const data = await api.orders.saveFeeds(parsed);
      setFeeds(data.feeds);
      setStats(data.stats);
      setDraft('');
      toast(`Uloženo ${parsed.length} feedů`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const refresh = async (id?: string) => {
    setBusy(id ?? 'all');
    try {
      const data = await api.orders.refreshFeeds(id);
      setFeeds(data.feeds);
      setStats(data.stats);
      const failed = data.result.filter(item => item.error);
      toast(failed.length
        ? `${failed.length} feedů selhalo: ${failed[0].error}`
        : `Staženo ${data.result.reduce((sum, item) => sum + item.orders, 0)} objednávek`,
        failed.length ? 'error' : undefined);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
      <label><Icon name="download" size={13} /> Feedy objednávek</label>
      <div className="desc">
        Z exportu objednávek se bere telefon na zákazníka — díky němu jde u zprávy,
        v chatu i při balení rovnou zavolat. Vlož adresy z administrace, každou na
        vlastní řádek, klidně i s popisem: <code>posledních 24h https://…</code>.
        Feed, který má v popisu „24h" nebo „poslední", se obnovuje každých pár minut,
        ostatní dvakrát denně.
      </div>

      {feeds.length > 0 && (
        <table className="pt-table" style={{ marginBottom: 10 }}>
          <thead>
            <tr><th>Feed</th><th>Trh</th><th>Objednávek</th><th>Naposledy</th><th /></tr>
          </thead>
          <tbody>
            {feeds.map(feed => (
              <tr key={feed.id}>
                <td>
                  {feed.label}
                  <div className="ig-muted" style={{ fontSize: 11 }}>{feed.urlHint}</div>
                  {feed.lastError && (
                    <div className="pt-warn" style={{ fontSize: 11 }}>{feed.lastError}</div>
                  )}
                </td>
                <td>{feed.market.toUpperCase()}</td>
                <td>{feed.orders}</td>
                <td className="ig-muted" style={{ fontSize: 11.5 }}>
                  {feed.lastSync ? new Date(feed.lastSync).toLocaleString('cs-CZ') : 'zatím nikdy'}
                </td>
                <td>
                  <button className="btn ghost small" disabled={!!busy}
                    onClick={() => refresh(feed.id)}>
                    {busy === feed.id ? <span className="spinner-inline" /> : 'Stáhnout'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {stats && stats.total > 0 && (
        <div className="ig-muted" style={{ fontSize: 12, marginBottom: 8 }}>
          Uloženo {stats.total} objednávek, z toho {stats.withPhone} s telefonem
          {' '}({Math.round(stats.withPhone / stats.total * 100)} %).
        </div>
      )}

      <textarea rows={4} value={draft} onChange={e => setDraft(e.target.value)}
        placeholder={'posledních 24h https://www.priklad.cz/export-orders-XXXX.xml\nCZ vše https://www.priklad.cz/export-orders-YYYY.xml'} />
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button className="btn primary" disabled={busy === 'save' || !draft.trim()} onClick={save}>
          {busy === 'save' ? <span className="spinner-inline" /> : null} Uložit feedy
        </button>
        <button className="btn ghost" disabled={!!busy || feeds.length === 0}
          onClick={() => refresh()}>
          {busy === 'all' ? <span className="spinner-inline" /> : <Icon name="refresh" size={13} />}
          Stáhnout vše
        </button>
      </div>
    </div>
  );
}

/**
 * Slovník zkratek pro dopravu a platbu.
 *
 * Na telefonu je v seznamu pošty na odznak místo asi pro dvacet znaků.
 * „Zásilkovna – výdejní místo" se tam nevejde, a hlavně to není to, co se
 * z odznaku ráno čte: jde o to, jestli balík míří na výdejnu nebo domů
 * a jestli je zaplaceno, nebo se bude vybírat dobírka.
 *
 * Nabízí se **jen to, co doopravdy je v objednávkách** — vypisovat všechno,
 * co e-shop umí, by znamenalo dvacet řádků, ze kterých se používají tři.
 * Prázdné pole neznamená „nic neukazuj": platí odhad, který je hned vedle
 * vidět, takže je jasné, co se ukáže, i než někdo něco napíše.
 */
/**
 * Doprava a doklady.
 *
 * Tři věci, které patří k sobě, protože se dělají v jednu chvíli — u stolu
 * s krabicemi: faktury k tisku, zásilky pro PPL a zásilky pro Zásilkovnu.
 * Každý dopravce má jinou cestu a je to vidět i tady:
 *
 *  - **PPL** má API (CPL), přístup ale vydávají na žádost. S ním se zásilky
 *    založí a štítky vytisknou na pozadí; bez něj jede soubor CSV a naučený
 *    postup v jejich klientské administraci.
 *  - **Zásilkovna** API má, takže se zásilka založí přímo a štítek přijde
 *    jako hotový PDF arch.
 *  - **Faktury** se stahují z administrace e-shopu; adresu se aplikace jednou
 *    naučí z toho, jak fakturu otevře člověk.
 */
/** Bez Client ID je API „vypnuté" jen proto, že chybí údaje — zaškrtávátko ukáže záměr */
const zapnutoProOkno = (n: PplApiNastaveni): PplApiNastaveni => ({ ...n, zapnuto: n.zapnuto || !n.clientId });

function ShippingField() {
  const toast = useToast();
  const [ppl, setPpl] = useState<PplSetup | null>(null);
  /* PPL API (CPL) — tajný klíč jen rozepsaný, uložený se do okna neposílá */
  const [pplApi, setPplApi] = useState<PplApiNastaveni | null>(null);
  const [pplTajne, setPplTajne] = useState('');
  const [pplProdukty, setPplProdukty] = useState<{ code: string; name: string }[]>([]);
  /* Balíkovna přes API České pošty — token a klíč jen rozepsané */
  const [cpApi, setCpApi] = useState<CpostApiNastaveni | null>(null);
  const [cpToken, setCpToken] = useState('');
  const [cpTajne, setCpTajne] = useState('');
  const [cpPouzit, setCpPouzit] = useState(true);
  const [zas, setZas] = useState<PacketaSetup | null>(null);
  const [bal, setBal] = useState<BalikovnaSetup | null>(null);
  const [balFields, setBalFields] = useState<{ key: string; label: string; hint: string }[]>([]);
  const [zasPass, setZasPass] = useState('');
  const [inv, setInv] = useState<InvoiceSetup | null>(null);
  const [logins, setLogins] = useState<PortalLogin[]>([]);
  /** Rozepsaná hesla — do stavu s uloženými údaji nepatří, ven se neposílají */
  const [pass, setPass] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState('');

  useEffect(() => {
    api.ppl.setup().then(setPpl).catch(() => {});
    api.ppl.apiNastaveni().then(n => setPplApi(zapnutoProOkno(n))).catch(() => {});
    api.balikovna.apiNastaveni().then(n => { setCpApi(n); setCpPouzit(n.zapnuto || !(n.maToken && n.maTajne)); }).catch(() => {});
    api.packeta.setup().then(setZas).catch(() => {});
    api.invoices.setup().then(setInv).catch(() => {});
    api.balikovna.setup().then(setBal).catch(() => {});
    api.balikovna.fields().then(setBalFields).catch(() => {});
    api.logins.list().then(setLogins).catch(() => {});
  }, []);

  const run = async (key: string, body: () => Promise<void>) => {
    setBusy(key);
    try { await body(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };

  return (
    <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
      <label><Icon name="truck" size={13} /> Doprava a doklady</label>
      <div className="desc">
        Co se dělá u stolu s krabicemi: faktury k tisku a zásilky dopravcům.
        Každý dopravce má jinou cestu — PPL přes soubor do jejich administrace,
        Zásilkovna přímo přes API.
      </div>

      {/*
        Přihlášení do administrací.

        Sezení v okně vydrží dlouho, ale jednou za čas vyprší — a to bývá
        zrovna ve chvíli, kdy člověk stojí u tiskárny. Uložené jméno a heslo
        se pak vyplní samo; heslo je zašifrované systémovým trezorem, stejně
        jako klíč k API, a z aplikace nikam neodchází.
      */}
      {logins.length > 0 && (
        <div className="field" style={{ marginTop: 10 }}>
          <label>Přihlášení do administrací</label>
          <div className="desc">
            Vyplní se, jakmile se objeví přihlašovací stránka — i uprostřed práce, když sezení
            vyprší. Heslo se ukládá zašifrované systémovým trezorem a nikam se neposílá.
            Dvoufázové přihlášení tím obejít nejde: kód dopíšeš ty.
          </div>
          {logins.map(one => (
            <div className="field-grid" key={one.id} style={{ marginTop: 6 }}>
              <div className="field"><label>{one.label} — jméno</label>
                <input value={one.user}
                  onChange={e => setLogins(list => list.map(x =>
                    x.id === one.id ? { ...x, user: e.target.value } : x))} />
                {/*
                  * Třetí údaj se ukazuje jen tam, kde ho portál chce. PPL se
                  * ptá na identifikaci firmy mezi jménem a heslem — bez ní se
                  * přihlásit nedá a aplikace do toho políčka dřív psala jméno.
                  */}
                {one.extraLabel && (
                  <>
                    <label style={{ marginTop: 6 }}>{one.extraLabel}</label>
                    <input value={one.extra}
                      placeholder="bez něj se PPL nepřihlásí"
                      onChange={e => setLogins(list => list.map(x =>
                        x.id === one.id ? { ...x, extra: e.target.value } : x))} />
                  </>
                )}
              </div>
              <div className="field"><label>Heslo {one.hasPassword ? '· uložené ✓' : ''}</label>
                <input type="password" value={pass[one.id] ?? ''}
                  placeholder={one.hasPassword ? '••••••••  (vyplň jen pro změnu)' : 'nenastaveno'}
                  onChange={e => setPass(p => ({ ...p, [one.id]: e.target.value }))} /></div>
              <div className="field" style={{ justifyContent: 'flex-end' }}>
                <label className="check-row">
                  <input type="checkbox" checked={one.auto}
                    onChange={e => setLogins(list => list.map(x =>
                      x.id === one.id ? { ...x, auto: e.target.checked } : x))} />
                  rovnou přihlásit
                </label>
                <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                  <button className="btn ghost" disabled={busy === `log${one.id}`}
                    onClick={() => run(`log${one.id}`, async () => {
                      setLogins(await api.logins.save(one.id, {
                        user: one.user, auto: one.auto, extra: one.extra,
                        ...(pass[one.id] ? { password: pass[one.id] } : {})
                      }));
                      setPass(p => ({ ...p, [one.id]: '' }));
                      toast('Uloženo.');
                    })}>Uložit</button>
                  {one.hasPassword && (
                    <button className="btn ghost" disabled={busy === `del${one.id}`}
                      onClick={() => run(`del${one.id}`, async () => {
                        setLogins(await api.logins.save(one.id, { password: '' }));
                        toast('Heslo smazáno.');
                      })}>Smazat heslo</button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ---------- faktury ---------- */}
      {inv && (
        <div className="field" style={{ marginTop: 10 }}>
          <label>Faktury — adresa v administraci</label>
          <input value={inv.template} placeholder="zatím nenaučená"
            onChange={e => setInv(v => v ? { ...v, template: e.target.value } : v)} />
          <div className="field-grid">
            <div className="field"><label>Kde se administrace otevírá</label>
              <input value={inv.adminHome}
                onChange={e => setInv(v => v ? { ...v, adminHome: e.target.value } : v)} /></div>
            {/*
              Když adresa faktury nese i vnitřní číslo faktury, dosadit se
              nedá — pak se odkaz hledá v detailu objednávky. Naučí se to
              samo; tady je to jen vidět a dá se to přepnout.
            */}
            <div className="field"><label>Jak se k faktuře jde</label>
              <select value={inv.mode}
                onChange={e => setInv(v => v ? { ...v, mode: e.target.value as 'template' | 'detail' } : v)}>
                <option value="template">přímou adresou</option>
                <option value="detail">přes detail objednávky</option>
              </select></div>
          </div>
          {inv.mode === 'detail' && (
            <div className="field"><label>Adresa detailu objednávky</label>
              <input value={inv.detailUrl} placeholder="…/orders/edit-order/default/{id}/"
                onChange={e => setInv(v => v ? { ...v, detailUrl: e.target.value } : v)} /></div>
          )}
          <div className="desc">
            Značky <code>{'{invoice}'}</code>, <code>{'{code}'}</code> a <code>{'{id}'}</code> se nahradí číslem
            faktury, číslem objednávky nebo vnitřním ID. Ručně to psát nemusíš — „Naučit" otevře
            administraci a stačí v ní otevřít jednu fakturu.
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="btn primary" disabled={busy === 'invSave'}
              onClick={() => run('invSave', async () => {
                /* Jen pole z tohohle formuláře — tisk faktur (tiskárna, kopie) se nastavuje v Balení a nesmí se přepsat starou kopií */
                setInv(await api.invoices.saveSetup({
                  template: inv.template, adminHome: inv.adminHome, mode: inv.mode,
                  detailUrl: inv.detailUrl, parallel: inv.parallel, openAfter: inv.openAfter
                }));
                toast('Uloženo.');
              })}>Uložit</button>
            {/* Učení sleduje provoz okna prohlížeče — to telefon neumí, adresa přijde z Macu */}
            {!jeIos() && <button className="btn ghost" disabled={busy === 'invLearn'}
              onClick={() => run('invLearn', async () => {
                const out = await api.invoices.learn();
                if ('error' in out) { toast(out.error, 'error'); return; }
                setInv(await api.invoices.setup());
                toast(`Naučeno podle: ${out.kind}.`);
              })}>
              {busy === 'invLearn' ? <span className="spinner-inline" /> : null} Naučit z administrace
            </button>}
            <label className="check-row" style={{ marginLeft: 4 }}>
              <input type="checkbox" checked={inv.openAfter}
                onChange={e => setInv(v => v ? { ...v, openAfter: e.target.checked } : v)} />
              otevřít po stažení
            </label>
            <span className="ig-muted" data-tip="Balení → šipka u Faktur → Nastavení tisku faktur">tiskárna faktur: v Balení</span>
            <span className="ig-muted">stahovat naráz:&nbsp;</span>
            <input type="number" min={1} max={8} value={inv.parallel} style={{ width: 60 }}
              onChange={e => setInv(v => v ? { ...v, parallel: Number(e.target.value) || 4 } : v)} />
          </div>
        </div>
      )}

      {/* ---------- PPL ---------- */}
      {ppl && (
        <div className="field" style={{ marginTop: 12 }}>
          <label>PPL — vývoz zásilek</label>
          <div className="field-grid">
            <div className="field"><label>Poznám podle názvu dopravy</label>
              <input value={ppl.carrier} placeholder="PPL"
                onChange={e => setPpl(v => v ? { ...v, carrier: e.target.value } : v)} /></div>
            <div className="field"><label>Uložená úloha v administraci PPL</label>
              <input value={ppl.mapping} placeholder="Upgates"
                onChange={e => setPpl(v => v ? { ...v, mapping: e.target.value } : v)} /></div>
            <div className="field"><label>Stránka importu</label>
              <input value={ppl.importUrl}
                onChange={e => setPpl(v => v ? { ...v, importUrl: e.target.value } : v)} /></div>
            <div className="field"><label>Seznam zásilek (odtud se tisknou štítky)</label>
              <input value={ppl.labelsUrl}
                onChange={e => setPpl(v => v ? { ...v, labelsUrl: e.target.value } : v)} /></div>
          </div>
          <label className="check-row">
            <input type="checkbox" checked={ppl.content}
              onChange={e => setPpl(v => v ? { ...v, content: e.target.checked } : v)} />
            přidat sloupec s obsahem zásilky („2 kravaty, motýlek")
          </label>
          {/*
            Hodnota zásilky. PPL si kolonku `total` mapuje na to, co se
            pojišťuje — a to je cena zboží, ne částka i s dopravou a dobírkou.
          */}
          <div className="field">
            <label>Hodnota zásilky (kolonka total)</label>
            <select value={ppl.value}
              onChange={e => setPpl(v => v ? { ...v, value: e.target.value as 'goods' | 'order' } : v)}>
              <option value="goods">cena zboží (to, co se pojišťuje)</option>
              <option value="order">celá objednávka včetně dopravy</option>
            </select>
          </div>
          {/*
            Délka poznámky. PPL delší text uřízne uprostřed slova — z „Prosím
            kurýra zavolat před domem" vytiskla „Prosím kurýra zavolat před
            dom", tedy přesně třicet znaků. Je to jejich hodnota, takže se dá
            přepsat, kdyby ji změnili.
          */}
          <div className="field">
            <label>Poznámka na štítek — kolik znaků</label>
            <input type="number" min={10} max={200} value={ppl.noteLimit}
              onChange={e => setPpl(v => v ? { ...v, noteLimit: Number(e.target.value) || 30 } : v)} />
            <div className="desc">
              Delší poznámku PPL uřízne sama, i uprostřed slova. Aplikace ji proto zkrátí na
              hranici slova a před vývozem ji necháš přepsat.
            </div>
          </div>
          <div className="desc">
            Obsah zásilky PPL nově chce, ale uložená úloha v jejich administraci o tom sloupci
            zatím vědět nemusí. Dokud si ho tam nenamapuješ, nech to vypnuté — jinak import spadne.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={busy === 'pplSave'}
              onClick={() => run('pplSave', async () => {
                setPpl(await api.ppl.saveSetup(ppl));
                toast('Uloženo.');
              })}>Uložit</button>
          </div>
        </div>
      )}

      {/* ---------- PPL API ---------- */}
      {pplApi && (
        <div className="field" style={{ marginTop: 12 }}>
          <label>PPL — API (zásilky a štítky na pozadí)</label>
          <div className="desc">
            S přístupem k API se zásilky PPL založí a štítky vytisknou bez administrace a bez okna.
            Client ID a Client Secret vydává PPL (obchodník nebo ithelp@ppl.cz). Bez nich jede PPL přes
            naučený postup v administraci.
          </div>
          <div className="field-grid">
            <div className="field"><label>Client ID</label>
              <input value={pplApi.clientId} autoComplete="off"
                onChange={e => setPplApi(v => v ? { ...v, clientId: e.target.value } : v)} /></div>
            <div className="field"><label>Client Secret</label>
              <input type="password" value={pplTajne} autoComplete="new-password"
                placeholder={pplApi.maTajne ? 'uloženo — nový jen přepíše' : ''}
                onChange={e => setPplTajne(e.target.value)} /></div>
          </div>
          <label className="check-row">
            <input type="checkbox" checked={pplApi.zapnuto}
              onChange={e => setPplApi(v => v ? { ...v, zapnuto: e.target.checked } : v)} />
            používat API (vypnuté = PPL přes administraci)
          </label>
          <label className="check-row">
            <input type="checkbox" checked={pplApi.test}
              onChange={e => setPplApi(v => v ? { ...v, test: e.target.checked } : v)} />
            testovací prostředí PPL (zásilky nejsou skutečné)
          </label>
          {pplProdukty.length > 0 && (
            <div className="field-grid">
              {([
                ['adresa', 'Na adresu'], ['adresaDobirka', 'Na adresu, dobírka'],
                ['vydejna', 'Výdejní místo / box'], ['vydejnaDobirka', 'Výdejní místo, dobírka'],
                ['zahranici', 'Zahraničí na adresu'], ['zahraniciDobirka', 'Zahraničí, dobírka'],
                ['zahraniciVydejna', 'Zahraničí, výdejní místo'], ['zahraniciVydejnaDobirka', 'Zahraničí, výdejní místo, dobírka']
              ] as [keyof PplApiProdukty, string][]).map(([k, nazev]) => (
                <div key={k} className="field"><label>{nazev}</label>
                  <select value={pplApi.produkty[k]}
                    onChange={e => setPplApi(v => v ? { ...v, produkty: { ...v.produkty, [k]: e.target.value } } : v)}>
                    {!pplProdukty.some(p => p.code === pplApi.produkty[k]) && <option value={pplApi.produkty[k]}>{pplApi.produkty[k]} (PPL ho nezná)</option>}
                    {pplProdukty.map(p => <option key={p.code} value={p.code}>{p.code} — {p.name}</option>)}
                  </select>
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={busy === 'pplApi'}
              onClick={() => run('pplApi', async () => {
                setPplApi(zapnutoProOkno(await api.ppl.apiUloz({ ...pplApi, ...(pplTajne ? { tajne: pplTajne } : {}) })));
                setPplTajne('');
                toast('Uloženo.');
              })}>Uložit</button>
            <button className="btn ghost" disabled={busy === 'pplApiTest' || !pplApi.clientId}
              onClick={() => run('pplApiTest', async () => {
                setPplApi(zapnutoProOkno(await api.ppl.apiUloz({ ...pplApi, ...(pplTajne ? { tajne: pplTajne } : {}) })));
                setPplTajne('');
                const out = await api.ppl.apiVyzkouset();
                setPplProdukty(out.produkty);
                toast(out.poznamka, out.chybi.length ? 'error' : undefined);
              })}>Vyzkoušet a načíst produkty</button>
          </div>
        </div>
      )}

      {/* ---------- Balíkovna API (Česká pošta B2B) ---------- */}
      {cpApi && (
        <div className="field" style={{ marginTop: 12 }}>
          <label>Balíkovna — API České pošty (zásilky a štítky na pozadí)</label>
          <div className="desc">
            S API se zásilky do Balíkovny (NB) i na adresu (DR) založí a štítky vytisknou bez Podání Online.
            Api-Token a secretKey si vygeneruješ v Pošta Online (B2B profil). Bez nich jede Balíkovna dál přes
            naučený postup. Nejdřív zkus testovací server — ostré podání je nevratné a účtuje se.
          </div>
          <div className="field-grid">
            <div className="field"><label>Api-Token</label>
              <input type="password" value={cpToken} autoComplete="new-password"
                placeholder={cpApi.maToken ? 'uloženo — nový jen přepíše' : ''} onChange={e => setCpToken(e.target.value)} /></div>
            <div className="field"><label>secretKey</label>
              <input type="password" value={cpTajne} autoComplete="new-password"
                placeholder={cpApi.maTajne ? 'uloženo — nový jen přepíše' : ''} onChange={e => setCpTajne(e.target.value)} /></div>
            <div className="field"><label>Technologické číslo (customerId)</label>
              <input value={cpApi.customerId} placeholder="např. M04048"
                onChange={e => setCpApi(v => v ? { ...v, customerId: e.target.value } : v)} /></div>
            <div className="field"><label>PSČ podací pošty</label>
              <input value={cpApi.postCode} onChange={e => setCpApi(v => v ? { ...v, postCode: e.target.value } : v)} /></div>
            <div className="field"><label>ID CČK (nepovinné)</label>
              <input value={cpApi.idContract} onChange={e => setCpApi(v => v ? { ...v, idContract: e.target.value } : v)} /></div>
            <div className="field"><label>Formulář štítku (idForm)</label>
              <input value={cpApi.idForm ?? ''} placeholder="výchozí České pošty"
                onChange={e => setCpApi(v => v ? { ...v, idForm: e.target.value.trim() === '' ? null : Number(e.target.value) || null } : v)} /></div>
          </div>
          <div className="field-grid">
            {([['nazev', 'Odesílatel'], ['ulice', 'Ulice a číslo'], ['obec', 'Obec'], ['psc', 'PSČ'], ['telefon', 'Telefon'], ['email', 'E-mail']] as const).map(([k, nazev]) => (
              <div key={k} className="field"><label>{nazev}</label>
                <input value={cpApi.odesilatel[k]} onChange={e => setCpApi(v => v ? { ...v, odesilatel: { ...v.odesilatel, [k]: e.target.value } } : v)} /></div>
            ))}
          </div>
          <div className="field-grid">
            <div className="field"><label>Účet pro dobírky — předčíslí</label>
              <input value={cpApi.ucet.predcisli} onChange={e => setCpApi(v => v ? { ...v, ucet: { ...v.ucet, predcisli: e.target.value } } : v)} /></div>
            <div className="field"><label>Číslo účtu</label>
              <input value={cpApi.ucet.cislo} onChange={e => setCpApi(v => v ? { ...v, ucet: { ...v.ucet, cislo: e.target.value } } : v)} /></div>
            <div className="field"><label>Kód banky</label>
              <input value={cpApi.ucet.banka} onChange={e => setCpApi(v => v ? { ...v, ucet: { ...v.ucet, banka: e.target.value } } : v)} /></div>
            <div className="field"><label>Prefix Balíkovna / na adresu</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input value={cpApi.prefixVydejna} style={{ width: 70 }} onChange={e => setCpApi(v => v ? { ...v, prefixVydejna: e.target.value.toUpperCase() } : v)} />
                <input value={cpApi.prefixAdresa} style={{ width: 70 }} onChange={e => setCpApi(v => v ? { ...v, prefixAdresa: e.target.value.toUpperCase() } : v)} />
              </div></div>
            <div className="field"><label>Doplňkové služby</label>
              <input value={cpApi.sluzby} placeholder="např. 7+45+S" onChange={e => setCpApi(v => v ? { ...v, sluzby: e.target.value } : v)} /></div>
            <div className="field"><label>Služba dobírky</label>
              <input value={cpApi.sluzbaDobirka} onChange={e => setCpApi(v => v ? { ...v, sluzbaDobirka: e.target.value } : v)} /></div>
          </div>
          <label className="check-row">
            <input type="checkbox" checked={cpPouzit} onChange={e => setCpPouzit(e.target.checked)} />
            používat API (vypnuté = Balíkovna přes Podání Online)
          </label>
          <label className="check-row">
            <input type="checkbox" checked={cpApi.test} onChange={e => setCpApi(v => v ? { ...v, test: e.target.checked } : v)} />
            testovací server České pošty (zásilky nejsou skutečné)
          </label>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={busy === 'cpApi'}
              onClick={() => run('cpApi', async () => {
                const n = await api.balikovna.apiUloz({ ...cpApi, zapnuto: cpPouzit, ...(cpToken ? { token: cpToken } : {}), ...(cpTajne ? { tajne: cpTajne } : {}) });
                setCpApi(n); setCpToken(''); setCpTajne('');
                toast('Uloženo.');
              })}>Uložit</button>
            <button className="btn ghost" disabled={busy === 'cpApiTest' || !((cpApi.maToken || cpToken) && (cpApi.maTajne || cpTajne))}
              onClick={() => run('cpApiTest', async () => {
                setCpApi(await api.balikovna.apiUloz({ ...cpApi, zapnuto: cpPouzit, ...(cpToken ? { token: cpToken } : {}), ...(cpTajne ? { tajne: cpTajne } : {}) }));
                setCpToken(''); setCpTajne('');
                toast(await api.balikovna.apiVyzkouset());
              })}>Vyzkoušet přihlášení</button>
          </div>
        </div>
      )}

      {/* ---------- Balíkovna ---------- */}
      {bal && (
        <div className="field" style={{ marginTop: 12 }}>
          <label>Balíkovna — Podání Online České pošty</label>
          <div className="desc">
            Podání Online nemá pevný formát: v konfiguraci importu se ke každému poli napíše,
            <b> ve kterém sloupci</b> ho hledat. Pořadí níž proto musí sedět s tvojí konfigurací —
            výchozí odpovídá tomu, co Česká pošta uvádí v návodech (Příjmení 1, Jméno 2, …).
            Soubor je v UTF-8.
          </div>
          <div className="field-grid">
            <div className="field"><label>Poznám podle názvu dopravy</label>
              <input value={bal.carrier}
                onChange={e => setBal(v => v ? { ...v, carrier: e.target.value } : v)} /></div>
            <div className="field"><label>Typ zásilky (kód produktu)</label>
              <input value={bal.type} placeholder="NB"
                onChange={e => setBal(v => v ? { ...v, type: e.target.value } : v)} /></div>
            <div className="field"><label>Doplňkové služby</label>
              <input value={bal.services} placeholder="nepovinné"
                onChange={e => setBal(v => v ? { ...v, services: e.target.value } : v)} /></div>
            <div className="field"><label>Poznámka — kolik znaků</label>
              <input type="number" min={10} max={200} value={bal.noteLimit}
                onChange={e => setBal(v => v ? { ...v, noteLimit: Number(e.target.value) || 50 } : v)} /></div>
            <div className="field"><label>Udaná cena</label>
              <select value={bal.value}
                onChange={e => setBal(v => v ? { ...v, value: e.target.value as 'goods' | 'order' } : v)}>
                <option value="goods">cena zboží</option>
                <option value="order">celá objednávka</option>
              </select></div>
          </div>
          <div className="field">
            <label>Pořadí sloupců</label>
            <input value={bal.order}
              onChange={e => setBal(v => v ? { ...v, order: e.target.value } : v)} />
            <div className="desc">
              Názvy oddělené čárkou. K dispozici je:{' '}
              {balFields.map((one, i) => (
                <span key={one.key}>
                  {i > 0 && ', '}
                  <code data-tip={one.hint}>{one.key}</code> ({one.label.toLowerCase()})
                </span>
              ))}.
            </div>
          </div>
          <label className="check-row">
            <input type="checkbox" checked={bal.header}
              onChange={e => setBal(v => v ? { ...v, header: e.target.checked } : v)} />
            první řádek s názvy sloupců
          </label>
          <div className="field-grid">
            <div className="field"><label>Podání Online</label>
              <input value={bal.portalUrl}
                onChange={e => setBal(v => v ? { ...v, portalUrl: e.target.value } : v)} /></div>
            <div className="field"><label>Stránka importu (naučená)</label>
              <input value={bal.importUrl} placeholder="zapamatuje se sama po prvním importu"
                onChange={e => setBal(v => v ? { ...v, importUrl: e.target.value } : v)} /></div>
          </div>
          <div className="desc">
            Podání Online je aplikace psaná v Angularu, kde se adresy skládají za běhu. Aplikace
            proto počká, až se na stránce objeví políčko pro soubor, vloží ho do něj a tu adresu si
            zapamatuje — příště otevře rovnou ji. Odeslání podání zůstává na tobě: je nevratné.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={busy === 'balSave'}
              onClick={() => run('balSave', async () => {
                setBal(await api.balikovna.saveSetup(bal));
                toast('Uloženo.');
              })}>Uložit</button>
            {!jeIos() && <button className="btn ghost" onClick={() => { void api.balikovna.open(); }}>
              Otevřít Podání Online
            </button>}
          </div>
        </div>
      )}

      {/* ---------- Zásilkovna ---------- */}
      {zas && (
        <div className="field" style={{ marginTop: 12 }}>
          <label>Zásilkovna — API {zas.hasPassword ? '· heslo uložené ✓' : '· heslo nenastavené'}</label>
          <input type="password" value={zasPass}
            placeholder={zas.hasPassword ? '••••••••  (vyplň jen pro změnu)' : 'API heslo z klientské sekce'}
            onChange={e => setZasPass(e.target.value)} />
          <div className="field-grid" style={{ marginTop: 6 }}>
            <div className="field"><label>Označení e-shopu</label>
              <input value={zas.eshop} placeholder="quentino.cz"
                onChange={e => setZas(v => v ? { ...v, eshop: e.target.value } : v)} /></div>
            <div className="field"><label>Poznám podle názvu dopravy</label>
              <input value={zas.carrier}
                onChange={e => setZas(v => v ? { ...v, carrier: e.target.value } : v)} /></div>
          </div>
          <div className="field-grid">
            <div className="field"><label>Výchozí váha (kg)</label>
              <input type="number" min={0} step={0.1} value={zas.defaultWeight}
                onChange={e => setZas(v => v ? { ...v, defaultWeight: Number(e.target.value) || 0 } : v)} /></div>
            <div className="field"><label>Poznámka — kolik znaků</label>
              <input type="number" min={10} max={255} value={zas.noteLimit}
                onChange={e => setZas(v => v ? { ...v, noteLimit: Number(e.target.value) || 128 } : v)} /></div>
          </div>
          <div className="desc">
            Velikost štítku (A6, A7, A8) a tisk na roli nebo na arch A4 — i načatý — se nastavuje
            v Balení → Tiskárna, u každého dopravce zvlášť.
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" disabled={busy === 'zasSave'}
              onClick={() => run('zasSave', async () => {
                setZas(await api.packeta.saveSetup({ ...zas, ...(zasPass ? { password: zasPass } : {}) }));
                setZasPass('');
                toast('Uloženo.');
              })}>Uložit</button>
            <button className="btn ghost" disabled={busy === 'zasTest'}
              onClick={() => run('zasTest', async () => toast(await api.packeta.test()))}>
              {busy === 'zasTest' ? <span className="spinner-inline" /> : null} Otestovat
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ShorthandField() {
  const [rows, setRows] = useState<ShorthandRow[]>([]);
  const [scope, setScope] = useState({ orders: 0, withShipment: 0, withPayment: 0 });
  const [busy, setBusy] = useState('');
  /** Ruční přidání — když e-shop dopravu zrovna zavedl nebo přejmenoval */
  const [adding, setAdding] = useState<{ kind: ShorthandRow['kind']; name: string; short: string } | null>(null);

  const take = (view: ShorthandView | null) => {
    setRows(Array.isArray(view?.rows) ? view!.rows : []);
    if (view?.scope) setScope(view.scope);
  };

  // Starší verze aplikace v telefonu kanál nezná a vrátí prázdno — pole
  // s rozhraním se kvůli tomu nesmí rozsypat
  useEffect(() => { api.shorthand.list().then(take).catch(() => {}); }, []);

  const save = (kind: ShorthandRow['kind'], name: string, value: string) => {
    setRows(prev => prev.map(one =>
      one.kind === kind && one.name === name ? { ...one, short: value } : one));
    setBusy(`${kind}:${name}`);
    api.shorthand.save(kind, name, value)
      .then(take)
      .catch(() => {})
      .finally(() => setBusy(''));
  };

  const group = (kind: ShorthandRow['kind'], title: string) => {
    const mine = rows.filter(one => one.kind === kind);
    return (
      <div className="sh-group">
        <b>{title}</b>
        {mine.map(row => (
          <label key={`${row.kind}:${row.name}`} className="sh-row">
            <span className="sh-name">
              <b>{row.name}</b>
              {/*
                * Co se do rodiny slilo. U dopravy je ve feedu jméno konkrétní
                * výdejny, takže jich pod jedním dopravcem bývají desítky —
                * bez ukázky by nešlo poznat, že se slučuje správně.
                */}
              {row.distinct > 1 && (
                <small title={row.samples.join('\n')}>
                  {row.distinct} názvů · {row.samples[0]}
                </small>
              )}
            </span>
            {/* Nula znamená „už to v objednávkách není, ale zkratka zůstala" */}
            <span className="sh-count">{row.count > 0 ? `${row.count}×` : 'ručně'}</span>
            <input value={row.short} placeholder={row.guess} spellCheck={false} maxLength={14}
              onChange={e => save(row.kind, row.name, e.target.value)} />
            {busy === `${row.kind}:${row.name}` && <span className="spinner-inline" />}
          </label>
        ))}
        {adding?.kind === kind ? (
          <div className="sh-row">
            <input className="sh-name-in" placeholder="Dopravce nebo způsob platby" autoFocus
              value={adding.name} onChange={e => setAdding({ ...adding, name: e.target.value })} />
            <input placeholder="zkratka" maxLength={14}
              value={adding.short} onChange={e => setAdding({ ...adding, short: e.target.value })} />
            <button className="btn ghost" disabled={!adding.name.trim() || !adding.short.trim()}
              onClick={() => {
                save(kind, adding.name.trim(), adding.short.trim());
                setAdding(null);
              }}>Uložit</button>
            <button className="btn ghost" onClick={() => setAdding(null)}>Zrušit</button>
          </div>
        ) : (
          <button className="btn ghost sh-add"
            onClick={() => setAdding({ kind, name: '', short: '' })}>
            <Icon name="plus" size={12} /> Přidat ručně
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="field" style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
      <label><Icon name="truck" size={13} /> Zkratky dopravy a plateb</label>
      <div className="desc">
        Co se ukáže u objednávky v seznamu pošty na telefonu — místo čísla a částky,
        které se z odznaku stejně nečtou. Řádek je <b>dopravce</b>, ne jednotlivá výdejna:
        ve feedu je u každé objednávky konkrétní pobočka („PPL ParcelBox — ABOX BRN
        Kounicova"), ale na odznaku má stát „PPL", ať je to kterákoli.
        Necháš-li pole prázdné, platí jméno v něm napsané.
      </div>
      <div className="sh-list">
        {group('shipment', 'Doprava')}
        {group('payment', 'Platba')}
      </div>
      {/*
        * Odkud se seznam bere. Bez tohohle řádku vypadalo prázdné nastavení
        * jako pokažené — a přitom jen nebylo z čeho brát.
        */}
      <div className="desc">
        {scope.orders === 0
          ? 'Nabídka se staví z načtených objednávek — zatím žádné nejsou, načti feed objednávek výš.'
          : `Z ${scope.orders} načtených objednávek má vyplněnou dopravu ${scope.withShipment}`
            + ` a platbu ${scope.withPayment}.`
            + (scope.withShipment === 0
              ? ' Starší objednávky dopravu nenesou — stáhni feed znovu, nebo si názvy přidej ručně.'
              : '')}
      </div>
    </div>
  );
}

/**
 * Napojení na Google Analytics.
 *
 * Patrik (2. 12.): „předělat závislost na Sequelu, aby se využívalo API
 * od Google". Výchozí je Google napřímo: týž servisní účet jako Google Ads
 * (klíč se nahrává v Reklamách), jeho e-mail se v GA4 přidá jako uživatel
 * a tady se vybere služba. Sequel zůstává jako záložní cesta.
 * Aplikace se ptá **jednou denně**.
 */
function Ga4Box() {
  const toast = useToast();
  const [cfg, setCfg] = useState<Ga4Config | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  /** Celá poslední odpověď — ukazuje se pod nastavením, ne v bublině */
  const [detail, setDetail] = useState('');

  /*
   * Starší telefonní aplikace posílá nastavení bez seznamu zdrojů — a
   * `apps.length` nad `undefined` shodilo celé okno nastavení do šedé
   * plochy. Chybějící pole se proto doplní hned při načtení.
   */
  useEffect(() => {
    api.ga4.get()
      .then(one => setCfg({ ...one, apps: Array.isArray(one?.apps) ? one.apps : [], appId: one?.appId ?? '' }))
      .catch(() => {});
  }, []);
  if (!cfg) return null;
  const apps = cfg.apps ?? [];
  const google = (cfg.provider ?? 'google') === 'google';

  const save = (patch: { enabled?: boolean; key?: string; endpoint?: string; appId?: string; provider?: 'google' | 'sequel'; propertyId?: string; propertyIds?: string[] }) => {
    api.ga4.save(patch).then(next => {
      setCfg({ ...next, apps: Array.isArray(next?.apps) ? next.apps : [] });
      if (patch.key !== undefined) setKey('');
    }).catch(e => toast(`Uložení selhalo: ${e.message}`, 'error'));
  };
  const nacti = () => {
    setBusy(true);
    api.ga4.apps()
      .then(list => {
        toast(list?.length ? `Našlo se ${list.length} ${google ? 'služeb' : 'zdrojů'}.`
          : google ? 'Servisní účet zatím nevidí žádnou službu — přidej jeho e-mail v GA4 jako Čtenáře.' : 'Sequel žádné zdroje nevrátil.');
        return api.ga4.get().then(next => setCfg({ ...next, apps: Array.isArray(next?.apps) ? next.apps : [] }));
      })
      .catch(e => toast(`Nepovedlo se: ${e.message}`, 'error'))
      .finally(() => setBusy(false));
  };

  return (
    <div className="field ga4-box">
      <label>Google Analytics {google ? '· napřímo přes Google' : '· přes Sequel'}{cfg.ready ? ' ✓' : ''}</label>
      <label className="check-row">
        <input type="checkbox" checked={cfg.enabled} onChange={e => save({ enabled: e.target.checked })} />
        Dotahovat návštěvnost do AI přehledu, reklam a zdroje objednávek (jednou denně)
      </label>
      <div className="pk-seg" role="group" aria-label="Odkud data">
        <button className={`pk-seg-btn ${google ? 'on' : ''}`} onClick={() => save({ provider: 'google' })}>Google (doporučeno)</button>
        <button className={`pk-seg-btn ${!google ? 'on' : ''}`} onClick={() => save({ provider: 'sequel' })}>Sequel</button>
      </div>
      {google ? (
        <>
          <ol className="desc ga4-kroky">
            <li>Klíč servisního účtu se nahrává v Reklamách → Nastavení → Google {cfg.serviceEmail ? <>— máš ho: <b>{cfg.serviceEmail}</b>{' '}
              <button className="linkish" onClick={() => { void navigator.clipboard?.writeText(cfg.serviceEmail ?? ''); toast('E-mail zkopírován.'); }}>kopírovat</button></> : <b>— zatím chybí</b>}.</li>
            <li>V Google Cloudu (projekt toho účtu) zapni <i>Google Analytics Data API</i> a <i>Google Analytics Admin API</i>.</li>
            <li>V GA4: Správce → Správa přístupu ke službě → + → vlož ten e-mail jako <b>Editor</b> (Čtenář stačí na čísla, Editor umí i publika).</li>
            <li>Tady: Načíst služby a vyber tu svou.</li>
          </ol>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" disabled={busy || !cfg.serviceEmail} onClick={nacti}>Načíst služby</button>
            <button className="btn" disabled={busy || !cfg.ready} onClick={() => {
              setBusy(true);
              api.ga4.test().then(message => toast(message)).catch(e => toast(`Nepovedlo se: ${e.message}`, 'error')).finally(() => setBusy(false));
            }}>{busy ? 'Zkouším…' : 'Vyzkoušet spojení'}</button>
          </div>
          {/* Patrik (2. 12.): pod jedním účtem CZ, SK i COM — vybrat jde víc služeb, čísla se sečtou */}
          {apps.length > 0 ? (
            <div className="ga4-sluzby" role="group" aria-label="Služby GA4">
              <span className="desc">Které weby počítat (víc = sečtou se; poradce je umí ukázat i zvlášť):</span>
              {apps.map(one => {
                const vybrane = cfg.propertyIds ?? (cfg.propertyId ? [cfg.propertyId] : []);
                const on = vybrane.includes(one.id);
                return (
                  <label key={one.id} className="check-row">
                    <input type="checkbox" checked={on}
                      onChange={e => save({ propertyIds: e.target.checked ? [...vybrane, one.id] : vybrane.filter(id => id !== one.id) })} />
                    {one.name} <span className="muted small">{one.id}</span>
                  </label>
                );
              })}
            </div>
          ) : (
            <input value={cfg.propertyId ?? ''} onChange={e => save({ propertyId: e.target.value })}
              placeholder="číslo služby GA4 (např. 412345678) — nebo Načíst služby" aria-label="Číslo služby GA4" />
          )}
        </>
      ) : (
        <>
          <input type="password" value={key} onChange={e => setKey(e.target.value)}
            placeholder={cfg.hasKey ? '••••••••  (vyplň jen pro změnu)' : 'sql_…'} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" disabled={!key.trim()} onClick={() => save({ key: key.trim() })}>Uložit klíč</button>
            <button className="btn" disabled={busy || !cfg.ready} onClick={() => {
              setBusy(true);
              api.ga4.test().then(message => toast(message)).catch(e => toast(`Nepovedlo se: ${e.message}`, 'error')).finally(() => setBusy(false));
            }}>{busy ? 'Zkouším…' : 'Vyzkoušet spojení'}</button>
            <button className="btn" disabled={busy || !cfg.hasKey} onClick={nacti}>Načíst zdroje</button>
          </div>
          {apps.length > 0 && (
            <select value={cfg.appId ?? ''} onChange={e => save({ appId: e.target.value })}>
              <option value="">— vyber zdroj v Sequelu —</option>
              {apps.map(one => <option key={one.id} value={one.id}>{one.name}</option>)}
            </select>
          )}
        </>
      )}
      <div className="desc">
        {google ? 'Čísla jdou rovnou z Google Analytics (Data API) — zdarma, bez prostředníka.' : 'Klíč z sequel.sh (Bearer). Ukládá se šifrovaně.'}
        {cfg.lastAt && <> Naposledy staženo {new Date(cfg.lastAt).toLocaleString('cs-CZ')}.</>}
        {cfg.lastError && <> Poslední chyba: {cfg.lastError}</>}
        {' '}
        <button className="linkish" onClick={() => {
          api.ga4.diagnostics().then(text => setDetail(text || 'Nic.')).catch(e => toast(`Nepovedlo se: ${e.message}`, 'error'));
        }}>Diagnostika</button>
        {' · '}
        <button className="linkish" onClick={() => {
          api.ga4.detail().then(text => setDetail(text || 'Zatím se nic neuložilo.')).catch(e => toast(`Nepovedlo se: ${e.message}`, 'error'));
        }}>Zobrazit poslední odpověď</button>
      </div>
      {detail && (
        <pre className="dg-detail" onClick={() => setDetail('')} title="Klepnutím zavřeš">{detail}</pre>
      )}
    </div>
  );
}

/**
 * Kde jsou uložená hesla — klíčenka, nebo klíč v datech aplikace.
 *
 * Výchozí je klíčenka: klíč drží systém a z disku se sám o sobě přečíst
 * nedá. Má to ale provozní háček, kvůli kterému tu je volba. macOS váže
 * přístup ke klíčence na **podpis aplikace**, a aplikace bez certifikátu
 * od Apple se podepisuje provizorně — takový podpis je po každém sestavení
 * jiný, takže se systém po každé aktualizaci ptá na heslo.
 *
 * Druhá možnost je klíč v datech aplikace. Je slabší (kdo přečte soubory
 * v domovské složce, přečte i klíč), ale ve stejné složce už leží databáze
 * s celou poštou — rozdíl je menší, než se zdá. Rozhodnutí patří
 * uživateli, ne nám.
 */
function SecureCard() {
  const toast = useToast();
  const [stav, setStav] = useState<{ mode: 'keychain' | 'local'; keychain: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.settings.secureMode().then(setStav).catch(() => {}); }, []);

  const prepni = async (mode: 'keychain' | 'local') => {
    if (!stav || busy || mode === stav.mode) return;
    setBusy(true);
    try {
      const out = await api.settings.setSecureMode(mode);
      setStav({ mode: out.mode, keychain: stav.keychain });
      toast(out.changed
        ? `Hotovo — přepsáno ${out.changed} uložených hodnot.`
        : 'Hotovo.');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  if (!stav) return null;
  return (
    <div className="sec-card">
      <div className="tabs">
        <button className={`tab ${stav.mode === 'keychain' ? 'active' : ''}`}
          disabled={busy || !stav.keychain}
          onClick={() => void prepni('keychain')}>Systémová klíčenka</button>
        <button className={`tab ${stav.mode === 'local' ? 'active' : ''}`}
          disabled={busy}
          onClick={() => void prepni('local')}>Klíč v datech aplikace</button>
      </div>
      <p className="desc">
        {stav.mode === 'keychain'
          ? <>Hesla a klíče drží <b>systémová klíčenka</b>. Je to bezpečnější, ale macOS váže
            přístup na podpis aplikace — a dokud aplikace nemá certifikát od Apple, je podpis po
            každém sestavení jiný, takže se systém <b>po každé aktualizaci zeptá na heslo</b>.</>
          : <>Hesla a klíče šifruje <b>klíč uložený v datech aplikace</b> (AES-256-GCM, soubor
            jen pro tvůj účet). Po aktualizaci se už na nic neptá. Je to slabší: kdo umí číst
            soubory v tvé domovské složce, přečte i ten klíč — ve stejné složce ale leží
            i databáze s poštou a zákazníky.</>}
      </p>
      <p className="desc">
        Přepnutí <b>rovnou přepíše, co je uložené</b>, takže se hesla nemusí zadávat znovu.
        Trvalé řešení je podepsat aplikaci certifikátem od Apple — pak podpis zůstává stejný
        a klíčenka se po aktualizaci neozve.
      </p>
    </div>
  );
}

/**
 * Trezor s hesly a klíči.
 *
 * Hesla k účtům a klíče (Upgates, Google Ads, Analytics, úložiště…) se
 * mezi Macy přenášejí jen zašifrované heslem trezoru. To heslo se zadává
 * na každém Macu jednou ručně — ve sdílené složce není, takže kdo by se
 * k ní dostal, z trezoru nic nepřečte.
 */
function VaultCard() {
  const toast = useToast();
  const [st, setSt] = useState<Awaited<ReturnType<typeof api.vault.status>> | null>(null);
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState(false);
  /* Ukázané heslo trezoru — jen dokud je nastavení otevřené */
  const [heslo, setHeslo] = useState<string | null>(null);
  useEffect(() => { api.vault.status().then(setSt).catch(() => setSt(null)); }, []);
  const ukazHeslo = async () => {
    try {
      const h = await api.vault.reveal();
      if (h) setHeslo(h);
      else toast('Heslo trezoru se tady nedá přečíst — zadej ho znovu, nebo ho zobraz na jiném zařízení.', 'error');
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };
  if (!st) return null;
  const save = async () => {
    setBusy(true);
    try {
      setSt(await api.vault.set(pass));
      setPass('');
      toast(st.exists ? 'Trezor odemčený — hesla a klíče se teď přenesou i sem' : 'Trezor založený — na ostatních zařízeních zadej stejné heslo');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="vault-card">
      <div className="vault-head">
        <Icon name="lock" size={14} />
        <b>Trezor s hesly a klíči</b>
        <span className={`vault-chip ${st.unlocked && !st.mismatch ? 'ok' : st.mismatch ? 'bad' : ''}`}>
          {st.mismatch ? 'heslo nesedí' : st.unlocked ? 'odemčený' : st.exists ? 'zamčený — zadej heslo' : 'nezaložený'}
        </span>
      </div>
      <div className="desc">
        Hesla k e-mailům a klíče (Upgates, Google Ads, Analytics, úložiště, AI…) se přenesou na ostatní Macy, iPhone a iPad
        <b> zašifrované heslem trezoru</b> (AES-256). Heslo zadej na každém zařízení jednou — stejné všude.
        Ve sdílené složce není, takže bez něj z trezoru nikdo nic nepřečte.
        {st.unlocked && ` Sdílí se ${st.counts.plain} nastavení a ${st.counts.secret} hesel a klíčů.`}
      </div>
      {st.mismatch && (
        <div className="desc" style={{ color: 'var(--danger)' }}>
          Heslo na tomhle Macu trezor ve složce neotevře — zadej heslo, které je na ostatních Macích.
        </div>
      )}
      {(!st.unlocked || st.mismatch) && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="password" value={pass} onChange={e => setPass(e.target.value)} autoComplete="new-password"
            placeholder={st.exists ? 'Heslo trezoru z ostatních Maců' : 'Nové heslo trezoru (aspoň 10 znaků)'} style={{ flex: 1 }} />
          <button className="btn primary" disabled={busy || pass.length < 10} onClick={save}>
            {st.exists ? 'Odemknout' : 'Založit trezor'}
          </button>
        </div>
      )}
      {st.unlocked && !st.mismatch && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="desc">{st.lastAt ? `Naposledy ${new Date(st.lastAt).toLocaleString('cs-CZ')} · ${st.lastResult}` : 'Proběhne při další synchronizaci.'}</span>
          <span style={{ flex: 1 }} />
          {heslo === null && (
            <button className="btn ghost vault-ukaz" onClick={ukazHeslo}
              data-tip="Ukáže heslo trezoru uložené na tomhle Macu — třeba k opsání na další Mac.">
              Zobrazit heslo
            </button>
          )}
          <button className="btn ghost" onClick={async () => { setHeslo(null); setSt(await api.vault.forget()); }}
            data-tip="Tenhle Mac přestane hesla a klíče přenášet. Na ostatních Macích ani ve složce se nic nesmaže.">
            Zapomenout heslo na tomhle Macu
          </button>
        </div>
      )}
      {st.unlocked && heslo !== null && (
        <div className="vault-heslo-radek" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span className="desc">Heslo trezoru:</span>
          <input className="vault-heslo" readOnly value={heslo} onFocus={e => e.currentTarget.select()}
            spellCheck={false} style={{ flex: 1, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }} />
          <button className="btn ghost" onClick={() => { void navigator.clipboard?.writeText(heslo); toast('Heslo trezoru zkopírováno.'); }}>
            Zkopírovat
          </button>
          <button className="btn ghost vault-skryj" onClick={() => setHeslo(null)}>Skrýt</button>
        </div>
      )}
    </div>
  );
}
