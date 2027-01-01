import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { IgOverview, ChatWaiting } from '@shared/types';
import { api } from '../../api';
import { useToast } from '../../toast';
import Icon from '../Icon';
import HelpButton from '../HelpPanel';
import WorkspaceSwitch, { Workspace, AiTool } from '../WorkspaceSwitch';
import { SidebarResizer } from '../../sidebar';
import { useIsPhone } from '../../mobile';
import { useEdgeBack } from '../../gestures';
import { Sheet, SheetActions } from '../Sheet';
import IgFeed from './IgFeed';
import IgCompose from './IgCompose';
import IgPosts from './IgPosts';
import IgQueue from './IgQueue';
import IgAccounts from './IgAccounts';
import IgBrand from './IgBrand';
import IgVideo from './IgVideo';
import PlanTelefon from '../telefon/PlanTelefon';
import PrispevekTelefon from '../telefon/PrispevekTelefon';
import VideoTelefon from '../telefon/VideoTelefon';

/*
 * `compose` je seznam rozdělaných, `new` je psaní nového příspěvku.
 * Dřív to bylo jedno: formulář na nový příspěvek stál nad seznamem a
 * kdo se šel podívat na rozdělanou práci, musel se k ní prorolovat přes
 * prázdný formulář, který zrovna nepotřeboval.
 */
/*
 * `posts` je plán i rozdělaná práce v jednom, `new` je psaní nového
 * příspěvku. Dřív to byly tři obrazovky — plán, rozdělané a formulář —
 * a rozdíl mezi prvními dvěma byl jen technický: v plánu byly příspěvky
 * bez textů, mezi rozdělanými ty s texty. Je to přitom jedna práce, jen
 * v jiné fázi, takže se hledalo na dvou místech.
 */
/*
 * `video` je střih videa s titulky. Je to obrazovka jednoho příspěvku,
 * ne samostatný nástroj — proto se do ní vchází z příspěvku a vrací se
 * zpátky do něj, a v nabídce vlevo pro ni položka není.
 */
export type IgView = 'feed' | 'posts' | 'new' | 'queue' | 'accounts' | 'brand' | 'video';

interface Props {
  onOpenSettings: () => void;
  onWorkspace: (w: Workspace) => void;
  chatUnread: number;
  /** Kdo čeká na odpověď v chatu — bublina u tlačítka chatu. */
  chatCeka?: ChatWaiting | null;
  /** Otevření nástroje z nabídky AI */
  onAiTool: (tool: AiTool) => void;
  /** Který nástroj AI je zrovna otevřený */
  activeTool?: AiTool;
  /** Příspěvek, který se má rovnou otevřít (ze schvalování v telefonu) */
  startPost?: number | null;
}

/**
 * Instagramový pracovní prostor. Sdílí s poštou vzhled i postranní panel,
 * ale obsah okna je jiný — pošta a sociální sítě spolu nesoupeří o místo.
 */
export default function InstagramWorkspace({ onOpenSettings, onWorkspace, chatUnread, chatCeka, onAiTool, activeTool, startPost }: Props) {
  const toast = useToast();
  const phone = useIsPhone();
  const [view, setView] = useState<IgView>(startPost ? 'new' : phone ? 'posts' : 'feed');
  const [overview, setOverview] = useState<IgOverview | null>(null);
  const [postId, setPostId] = useState<number | null>(startPost ?? null);
  const [syncing, setSyncing] = useState(false);
  const [moreSheet, setMoreSheet] = useState(false);

  const load = useCallback(async () => {
    try {
      setOverview(await api.ig.overview());
    } catch (e: any) {
      toast(e.message, 'error');
    }
  }, [toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => api.on('ig:changed', () => { load(); }), [load]);

  // Návrat z přihlášení v prohlížeči
  useEffect(() => api.on('ig:connected', (p: any) => {
    if (p?.error) { toast(p.error, 'error'); return; }
    if (p?.saved) {
      toast(`Účet @${p.saved.username} je připojený jako ${p.saved.lang}.`);
      load();
    }
    if (p?.pick) {
      setView('accounts');
      toast('Vyber, který účet se má připojit.');
    }
  }), [toast, load]);

  /* Každá obrazovka začíná nahoře, jen do plánu se vrací tam, kde se z něj odešlo */
  const hlavni = useRef<HTMLDivElement | null>(null);
  const kdeVPlanu = useRef(0);
  const predtim = useRef(view);
  useLayoutEffect(() => {
    if (phone && predtim.current !== view) hlavni.current?.scrollTo(0, view === 'posts' ? kdeVPlanu.current : 0);
    predtim.current = view;
  }, [view, phone]);

  useEdgeBack(() => setView(v => (v === 'video' ? 'new' : 'posts')), phone && (view === 'new' || view === 'video'));

  const openPost = useCallback((id: number) => { setPostId(id); setView('new'); }, []);

  const newPost = useCallback(() => { setPostId(null); setView('new'); }, []);

  /*
   * Střih videa z postranní nabídky.
   *
   * Projekt se ukládá k číslu příspěvku, takže nějaký existovat musí.
   * Nutit ale člověka, aby ho nejdřív založil a pak hledal tlačítko
   * v médiích, je práce navíc za nic — proto se při vstupu „z ničeho"
   * příspěvek založí sám a pojmenuje, ať se dá v seznamu poznat.
   * Když už je nějaký otevřený, pokračuje se v něm.
   */
  const openVideo = useCallback(async () => {
    try {
      const id = postId ?? await api.ig.videoNew();
      setPostId(id);
      setView('video');
    } catch (e: any) {
      toast(e.message, 'error');
    }
  }, [postId, toast]);

  const sync = useCallback(async (full = false) => {
    if (!overview?.hasSource) { toast('Nejdřív připoj zdrojový účet.', 'error'); setView('accounts'); return; }
    setSyncing(true);
    try {
      const n = await api.ig.sync(full);
      toast(n > 0 ? `Načteno ${n} příspěvků.` : 'Žádné nové příspěvky.');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setSyncing(false);
    }
  }, [overview, toast]);

  const item = (v: IgView, icon: string, label: string, count?: number, tip?: string) => (
    <button className={`side-item ${view === v ? 'active' : ''}`} onClick={() => setView(v)} data-tip={tip}>
      <span className="icon"><Icon name={icon} /></span>
      <span className="label">{label}</span>
      {count ? <span className="count">{count}</span> : null}
    </button>
  );

  const needsSetup = overview && (!overview.connection.hasAppId || !overview.storageReady || !overview.hasSource);
  const setupHint = !overview?.connection.hasAppId
    ? 'Chybí Meta aplikace'
    : !overview?.storageReady
      ? 'Chybí úložiště médií'
      : 'Není připojený zdrojový účet';

  /*
   * Na telefonu se z postranního panelu dělal vodorovný pás pilulek. Pět
   * položek se do šířky nevejde, takže poslední dvě zůstaly za okrajem a
   * nic nenaznačovalo, že tam jsou — a hlavní akce („Nový příspěvek")
   * soutěžila o místo s přepínáním obrazovek, i když je to něco úplně
   * jiného. Proto tři obrazovky do přepínače na celou šířku, nastavení
   * pod tlačítko „…" a psaní nového příspěvku do plovoucího tlačítka
   * u palce.
   */
  const tab = (v: IgView, label: string, count?: number) => (
    <button className={view === v ? 'active' : ''} onClick={() => setView(v)}>
      {label}
      {count ? <span className="ig-nav-count">{count}</span> : null}
    </button>
  );

  if (phone) {
    return (
      <div className="app ig-app ig-phone" data-pane={view === 'new' || view === 'video' ? 'detail' : undefined}>
        {view !== 'new' && view !== 'video' && <div className="ig-topbar">
          <div className="ig-nav">
            {tab('posts', 'Plán')}
            {tab('feed', 'Instagram')}
            {tab('queue', 'Fronta', (overview?.queued ?? 0) + (overview?.failed ?? 0))}
          </div>
          <button
            className={`m-round ${needsSetup ? 'warn' : ''} ${view === 'accounts' || view === 'brand' ? 'on' : ''}`}
            onClick={() => setMoreSheet(true)}
            aria-label="Účty, značka a nastavení">
            <Icon name="dots" size={18} />
          </button>
        </div>}

        <div className="ig-main" ref={hlavni} onScroll={e => { if (view === 'posts') kdeVPlanu.current = e.currentTarget.scrollTop; }}>
          {view === 'feed' && overview && (
            <IgFeed overview={overview} onOpenPost={openPost} onSyncAll={() => sync(true)} />
          )}
          {view === 'posts' && overview && (
            <PlanTelefon overview={overview} onOpen={openPost} onNovy={newPost} onVideo={async () => {
              try { setPostId(await api.ig.videoNew()); setView('video'); } catch (e: any) { toast(e.message, 'error'); }
            }} />
          )}
          {view === 'new' && overview && (
            <PrispevekTelefon overview={overview} postId={postId} onPostId={setPostId}
              onBack={() => setView('posts')} onVideo={id => { setPostId(id); setView('video'); }} />
          )}
          {view === 'video' && overview && <VideoTelefon overview={overview} postId={postId} onBack={() => setView('new')} />}
          {view === 'queue' && overview && <IgQueue overview={overview} onOpenPost={openPost} />}
          {view === 'accounts' && overview && <IgAccounts overview={overview} onChanged={load} />}
          {view === 'brand' && overview && <IgBrand overview={overview} onChanged={load} />}
        </div>

        {/* Nový příspěvek je to, kvůli čemu se sem chodí — patří pod palec.
            Nad nastavením účtů by ale jen překážel, tam se nic nepíše. */}
        {view === 'queue' && (
          <button className="ig-fab" onClick={newPost} aria-label="Nový příspěvek">
            <Icon name="plus" size={24} />
          </button>
        )}

        {moreSheet && (
          <Sheet title="Social" onClose={() => setMoreSheet(false)}>
            <SheetActions
              onDone={() => setMoreSheet(false)}
              actions={[
                {
                  icon: 'users',
                  label: 'Účty a připojení',
                  hint: needsSetup ? setupHint : undefined,
                  active: view === 'accounts',
                  onClick: () => setView('accounts')
                },
                {
                  icon: 'sparkles',
                  label: 'Značka a trhy',
                  active: view === 'brand',
                  onClick: () => setView('brand')
                },
                {
                  icon: 'refresh',
                  label: syncing ? 'Načítám…' : 'Načíst nové příspěvky',
                  busy: syncing,
                  onClick: () => sync(false)
                },
                { icon: 'settings', label: 'Nastavení', onClick: onOpenSettings }
              ]}
            />
          </Sheet>
        )}
      </div>
    );
  }

  return (
    <div className="app ig-app">
      <SidebarResizer />
      <div className="sidebar">
        <div className="brand">quentino<span> social</span></div>

        <WorkspaceSwitch current="instagram" onChange={onWorkspace} chatUnread={chatUnread} chatCeka={chatCeka}
          onAiTool={onAiTool} activeTool={activeTool} />

        <button className="btn-compose" onClick={newPost}>
          {/* Na telefonu je z panelu vodorovný pás — dlouhý popisek by z něj
              vytlačil ostatní záložky */}
          <Icon name="plus" size={15} /> {phone ? 'Nový' : 'Nový příspěvek'}
        </button>

        <div className="side-scroll">
          <div className="side-section">Obsah</div>
          {item('feed', 'layers', 'Feed', undefined, 'Příspěvky ze zdrojového účtu — odsud se přepisují pro další trhy')}
          {/*
            * Plán je první v řadě schválně: je to obrazovka, od které se
            * začíná měsíc. Rozdělané příspěvky jsou až důsledek toho, co
            * se v plánu rozhodlo.
            */}
          {item('posts', 'sunrise', 'Příspěvky', undefined,
            'Plán i rozdělaná práce — co se blíží a co k tomu ještě chybí')}
          {item('queue', 'clock', 'Fronta a plán', (overview?.queued ?? 0) + (overview?.failed ?? 0))}
          {/*
            * Střih videa má v nabídce vlastní položku, i když patří
            * k příspěvku. Bez ní se hledal: je to krok uvnitř příspěvku
            * a nikdo nečeká, že se k němu jde přes „Otevřít" a sekci
            * médií. Odsud se do něj vejde rovnou.
            */}
          <button className={`side-item ${view === 'video' ? 'active' : ''}`} onClick={openVideo}
            data-tip="Sestříhat video, přidat titulky a přeložit je pro ostatní trhy">
            <span className="icon"><Icon name="play" /></span>
            <span className="label">Video s titulky</span>
          </button>

          <div className="side-section">Nastavení</div>
          {item('accounts', 'users', 'Účty a připojení')}
          {item('brand', 'sparkles', 'Značka a trhy')}

          {needsSetup && (
            <button className="ig-setup-hint" onClick={() => setView('accounts')}>
              <Icon name="zap" size={13} />
              {setupHint}
            </button>
          )}
        </div>

        <div className="sidebar-footer">
          <button className="side-item" onClick={() => sync(false)} disabled={syncing}>
            <span className={`icon ${syncing ? 'spinning' : ''}`}><Icon name="refresh" /></span>
            <span className="label">{syncing ? 'Načítám…' : 'Načíst nové'}</span>
          </button>
          <button className="side-item" onClick={onOpenSettings}>
            <span className="icon"><Icon name="settings" /></span>
            <span className="label">Nastavení</span>
          </button>
          <HelpButton topic="instagram" className="side-item" label="Nápověda" />
        </div>
      </div>

      <div className="ig-main">
        {view === 'feed' && overview && (
          <IgFeed overview={overview} onOpenPost={openPost} onSyncAll={() => sync(true)} />
        )}
        {view === 'posts' && overview && (
          <IgPosts overview={overview} onOpenPost={id => { setPostId(id); setView('new'); }} />
        )}
        {view === 'new' && overview && (
          <IgCompose
            overview={overview}
            postId={postId}
            onPostId={setPostId}
            onGoQueue={() => setView('queue')}
            onGoVideo={id => { setPostId(id); setView('video'); }}
          />
        )}
        {view === 'video' && overview && (
          <IgVideo overview={overview} postId={postId} onBack={() => setView('new')} />
        )}
        {view === 'queue' && overview && <IgQueue overview={overview} onOpenPost={openPost} />}
        {view === 'accounts' && overview && <IgAccounts overview={overview} onChanged={load} />}
        {view === 'brand' && overview && <IgBrand overview={overview} onChanged={load} />}
      </div>
    </div>
  );
}
