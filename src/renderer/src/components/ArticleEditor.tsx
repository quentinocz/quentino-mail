import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ArticleDetail, ArticleBrief, PtransProduct, ArticleProduct, ArticleSeo, ArticleCategory, MediaFile } from '@shared/types';

/** Článek vykreslený pro ruční kontrolu odkazů. */
interface ArticleReview {
  title: string;
  html: string;
  links: {
    index: number; url: string; text: string; kind: string; status: number | null;
    note: string; suggestion: string | null; unverified: boolean;
  }[];
}
import { api } from '../api';
import { pickForArticle, uploadToShop } from '../shopfiles';
import { useToast } from '../toast';
import Icon from './Icon';
import { Seg, ImageCard, VideoCard, CategoryPicker, KnowledgeCard, ArticleLinkPicker } from './ArticleBriefParts';
import ArticleLooks from './ArticleLooks';

/**
 * Editor jednoho článku — tři panely.
 *
 * **Zadání** je to, z čeho článek vzniká: téma, produkty, obrázky, délka.
 * Zůstává uložené, takže se dá kdykoli přegenerovat.
 * **Text** je výsledek po jazycích. Vedle sebe je text a náhled, protože
 * článek je HTML a bez náhledu se nedá posoudit.
 * **Odkazy** ukazují, kam článek odkazuje, a co se z toho na jiných trzích
 * nenajde.
 */

type Lang = { code: string; label: string };

/** JSON se seřazenými klíči — na porovnání, jestli je co ukládat */
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]]))
    : v));
}

/* ==================== Zadání ==================== */

export function ArticleBriefPanel({ article, langs, lengths, busy, onChanged, onGenerated, onManageKnowledge }: {
  article: ArticleDetail;
  langs: Lang[];
  lengths: { label: string; words: number }[];
  busy: boolean;
  onChanged: () => void;
  onGenerated: () => void;
  /** Přepne na záložku Znalosti */
  onManageKnowledge?: () => void;
}) {
  const toast = useToast();
  const [topic, setTopic] = useState(article.topic);
  const [title, setTitle] = useState(article.brief.title);
  const [titleFixed, setTitleFixed] = useState(article.brief.titleFixed);
  const [wordCount, setWordCount] = useState(article.wordCount);
  const [pick, setPick] = useState<string[]>(article.langs);
  // Jak vzniknou jazykové mutace. Výchozí je překlad: články pak mají stejnou
  // stavbu i odkazy a stojí zlomek toho, co psát každý jazyk zvlášť.
  const [mode, setMode] = useState<'translate' | 'each'>('translate');
  const [brief, setBrief] = useState<ArticleBrief>(article.brief);
  const [terms, setTerms] = useState(article.terms);
  const [prompt, setPrompt] = useState(article.prompt);
  const [showPrompt, setShowPrompt] = useState(false);
  const [picker, setPicker] = useState(false);
  const [catPicker, setCatPicker] = useState(false);
  const [artPicker, setArtPicker] = useState(false);
  /** Nově přidané video z YouTube dostane kurzor do adresy */
  const [focusVideo, setFocusVideo] = useState(-1);
  const [products, setProducts] = useState<ArticleProduct[]>([]);
  const [working, setWorking] = useState('');
  /** Co se právě děje při nahrávání fotek a videí na e-shop */
  const [upload, setUpload] = useState('');
  /**
   * Soubory, u kterých se nepodařilo přečíst adresu — ať je co doplnit ručně.
   *
   * Drží se i **vysvětlení od aplikace**. Hlavní proces ke každému souboru
   * píše, co se stalo a co s tím (kam se soubor odložil, co na stránce
   * našel), a tohle okno to zahazovalo — zbyla věta „u 1 se nepodařilo
   * přečíst adresu", ze které se nedalo poznat vůbec nic.
   */
  const [unresolved, setUnresolved] = useState<{ name: string; note: string }[]>([]);

  useEffect(() => {
    setTopic(article.topic);
    setTitle(article.brief.title);
    setTitleFixed(article.brief.titleFixed);
    setWordCount(article.wordCount);
    setPick(article.langs);
    setBrief(article.brief);
    setTerms(article.terms);
    setPrompt(article.prompt);
  }, [article.id]);

  // Názvy vybraných produktů — v zadání se ukazuje, co se do článku dostane
  useEffect(() => {
    if (brief.products.length === 0) { setProducts([]); return; }
    api.articles.products(brief.products, article.sourceLang).then(setProducts).catch(() => {});
  }, [brief.products, article.sourceLang]);

  const patchBrief = (part: Partial<ArticleBrief>) => setBrief(prev => ({ ...prev, ...part }));

  /**
   * Fotky a videa z počítače rovnou do článku.
   *
   * Převede se (WebP, WebM), nahraje do souborů na e-shopu a zpátky přijde
   * adresa, která se vloží do zadání. Bez toho je to trojí ruční práce:
   * převést někde jinde, nahrát v administraci a adresu odtud opsat.
   *
   * Když se adresa nepřečte, řádek se **stejně přidá** — jen s prázdnou
   * adresou a poznámkou. Soubor na e-shopu je a stačí adresu doplnit;
   * zahodit řádek by znamenalo nahrávat znovu.
   */
  const uploadMedia = async (kind: 'image' | 'video') => {
    if (upload) return;
    let files;
    try {
      files = (await pickForArticle(kind)).filter(one => (kind === 'video'
        ? one.kind === 'video'
        : one.kind === 'image'));
    } catch (e: any) {
      return toast(e.message, 'error');
    }
    if (files.length === 0) {
      return toast(kind === 'video' ? 'Žádné video nevybráno.' : 'Žádná fotka nevybrána.');
    }
    await uploadFiles(kind, files);
  };

  /*
   * Přetažení z Finderu (Patrik, 23. 12.: výběr souboru se na Macu
   * zasekl). Přetažení systémový výběr vůbec nepotřebuje — cestu k souboru
   * dá Electron rovnou z okna.
   */
  const [dropKind, setDropKind] = useState<'' | 'image' | 'video'>('');
  const dropMedia = async (kind: 'image' | 'video', list: FileList) => {
    if (upload) return;
    const paths = api.cestySouboru(list);
    if (paths.length === 0) { toast('Soubor se nepodařilo převzít — přetáhni ho z Finderu.', 'error'); return; }
    try {
      const files = (await api.media.add(paths)).filter(one => one.kind === kind);
      if (files.length === 0) {
        toast(kind === 'video' ? 'Mezi přetaženými soubory není video (mp4, mov…).' : 'Mezi přetaženými soubory není fotka.', 'error');
        return;
      }
      await uploadFiles(kind, files);
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };
  const dropProps = (kind: 'image' | 'video') => ({
    onDragOver: (e: React.DragEvent) => {
      if (!Array.from(e.dataTransfer?.types ?? []).includes('Files')) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (dropKind !== kind) setDropKind(kind);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropKind('');
    },
    onDrop: (e: React.DragEvent) => {
      if (!e.dataTransfer?.files?.length) return;
      e.preventDefault();
      setDropKind('');
      void dropMedia(kind, e.dataTransfer.files);
    }
  });

  const uploadFiles = async (kind: 'image' | 'video', files: MediaFile[]) => {
    setUnresolved([]);
    setUpload('Připravuju…');
    try {
      const done = await uploadToShop(files, setUpload);
      if (kind === 'video') {
        patchBrief({
          videos: [...(brief.videos ?? []), ...done.map(one => ({
            url: one.url, description: '', caption: '', captionMode: 'exact' as const, play: 'click' as const,
            size: 'medium' as const, layout: 'block' as const
          }))]
        });
      } else {
        patchBrief({
          images: [...brief.images, ...done.map(one => ({
            url: one.url, description: '', caption: '', captionMode: 'exact' as const,
            size: 'auto' as const, layout: 'block' as const
          }))]
        });
      }
      const missing = done.filter(one => !one.url);
      setUnresolved(missing.map(one => ({ name: one.name, note: one.note ?? '' })));
      toast(missing.length === 0
        ? `Nahráno ${done.length} souborů a adresy jsou v zadání.`
        : `Nahráno ${done.length}, ale u ${missing.length} se nepodařilo přečíst adresu.`,
      missing.length === 0 ? undefined : 'error');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setUpload('');
    }
  };

  /*
   * Jak se která adresa dohledala. `domain` znamená „jen jsem vyměnil
   * doménu" — tedy odhad, který na cizím trhu nemusí existovat. Takové
   * políčko se zvýrazní, ať se odkaz do prázdna nedostane do článku.
   */
  const [linkVia, setLinkVia] = useState<Record<string, string>>({});

  /**
   * Doplní slovenskou a anglickou adresu odkazu z české.
   *
   * Ručně opisovat tři adresy u každého odkazu je práce, kterou aplikace
   * umí udělat sama — mapu adres má z importovaných článků a z produktů.
   * Přepisuje se **jen prázdné**, ať se ručně doladěná adresa neztratí;
   * tlačítko „dohledat" přepíše všechno.
   */
  const [linkBusy, setLinkBusy] = useState<number | null>(null);

  const fillLinks = useCallback(async (index: number, force = false) => {
    const link = brief.links[index];
    const source = link?.urls[article.sourceLang]?.trim();
    if (!source) return;
    setLinkBusy(index);
    try {
      const found = await api.articles.linkUrls(source, article.sourceLang);
      const urls = { ...link.urls };
      const via: Record<string, string> = {};
      for (const [lang, one] of Object.entries(found)) {
        if (lang === article.sourceLang) continue;
        via[`${index}:${lang}`] = one.via;
        if (force || !urls[lang]) urls[lang] = one.url;
      }
      setLinkVia(prev => ({ ...prev, ...via }));
      setBrief(prev => {
        const next = [...prev.links];
        next[index] = { ...next[index], urls };
        return { ...prev, links: next };
      });
    } catch {
      // Nepodařilo se dohledat — adresy zůstanou na člověku, nic se nerozbije
    } finally {
      setLinkBusy(null);
    }
  }, [brief.links, article.sourceLang]);

  const save = useCallback(async (extra: Record<string, unknown> = {}) => {
    await api.articles.save({
      id: article.id, topic, wordCount, langs: pick, prompt,
      brief: { ...brief, title, titleFixed }, terms, ...extra
    });
    onChanged();
  }, [article.id, topic, wordCount, pick, prompt, brief, title, titleFixed, terms, onChanged]);

  const saveOnly = async () => {
    try { await save(); setSavedAt(Date.now()); toast('Zadání uloženo'); }
    catch (e: any) { toast(e.message, 'error'); }
  };

  /*
   * Zadání se ukládá samo. Přepnutím na Text nebo na jiný článek se
   * rozepsané zadání dřív tiše ztratilo — tlačítko „Uložit zadání" bylo
   * jediná cesta a dalo se na něj snadno zapomenout.
   */
  const [savedAt, setSavedAt] = useState(0);
  const snapshot = stable({ topic, wordCount, pick, prompt, brief: { ...brief, title, titleFixed }, terms });
  const stored = stable({
    topic: article.topic, wordCount: article.wordCount, pick: article.langs, prompt: article.prompt,
    brief: article.brief, terms: article.terms
  });
  const briefDirty = snapshot !== stored;
  useEffect(() => {
    if (!briefDirty || busy || working) return;
    const timer = setTimeout(() => {
      save().then(() => setSavedAt(Date.now())).catch(() => { /* zůstane tlačítko */ });
    }, 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot]);

  const analyse = async () => {
    if (!topic.trim()) { toast('Nejdřív napiš, o čem má článek být.', 'error'); return; }
    setWorking('terms');
    try {
      const result = await api.articles.terms(topic, article.sourceLang, title);
      setTerms(result);
      await save({ terms: result });
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setWorking('');
    }
  };

  const generate = async (force: boolean) => {
    if (!topic.trim() && !title.trim()) { toast('Doplň název nebo téma.', 'error'); return; }
    if (pick.length === 0) { toast('Vyber aspoň jeden jazyk.', 'error'); return; }
    if (force) {
      const manual = article.versions.filter(v => pick.includes(v.lang) && v.state === 'manual').map(v => v.lang.toUpperCase());
      if (!window.confirm(`Napsat článek znovu? Přepíše se text v ${pick.map(l => l.toUpperCase()).join(', ')}`
        + (manual.length ? ` — včetně ručních úprav v ${manual.join(', ')}.` : '.'))) return;
    }
    setWorking('generate');
    try {
      await save();
      const result = await api.articles.generate({
        articleId: article.id, topic, title, titleFixed, langs: pick, wordCount, mode,
        brief: { ...brief, title, titleFixed }, prompt, force
      });
      if (result.errors.length) toast(result.errors.join(' · '), 'error');
      else toast(`Hotovo: ${result.langs.map(l => l.toUpperCase()).join(', ')}`);
      onChanged();
      onGenerated();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setWorking('');
    }
  };

  const translate = async () => {
    const missing = pick.filter(lang => !article.versions.find(v => v.lang === lang && v.long));
    if (missing.length === 0) { toast('Všechny vybrané jazyky už text mají.'); return; }
    setWorking('translate');
    try {
      const result = await api.articles.translate(article.id, missing);
      if (result.unresolved.length) {
        toast(`Přeloženo, ale ${result.unresolved.length} odkazů se nepodařilo převést — najdeš je v záložce Odkazy.`, 'error');
      } else if (result.errors.length) {
        toast(result.errors.join(' · '), 'error');
      } else {
        toast(`Přeloženo do ${result.langs.map(l => l.toUpperCase()).join(', ')}`);
      }
      onChanged();
      onGenerated();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setWorking('');
    }
  };

  const hasText = article.versions.some(v => v.long);
  const knowledge = brief.knowledge ?? { use: true, ids: null };
  const listingIndex = Math.max(0, brief.images.findIndex(img => img.isListing));

  const setImage = (index: number, next: ArticleBrief['images'][number]) => {
    const list = [...brief.images];
    list[index] = next;
    patchBrief({ images: list });
  };
  const setVideo = (index: number, next: ArticleBrief['videos'][number]) => {
    const list = [...(brief.videos ?? [])];
    list[index] = next;
    patchBrief({ videos: list });
  };
  const setLink = (index: number, next: ArticleBrief['links'][number]) => {
    const list = [...brief.links];
    list[index] = next;
    patchBrief({ links: list });
  };

  /*
   * Kategorie ze stromu: adresy ve všech jazycích přijdou z exportu
   * kategorií. Kde v exportu chybí, dohledá je mapa adres jako u ručně
   * zadaného odkazu.
   */
  const addCategories = (items: ArticleCategory[]) => {
    const start = brief.links.length;
    const added = items.filter(one => !brief.links.some(l => l.category === one.code))
      .map(one => ({ name: one.name, urls: { ...one.urls }, category: one.code }));
    if (added.length === 0) return;
    setBrief(prev => ({ ...prev, links: [...prev.links, ...added] }));
    added.forEach((one, i) => {
      if (langs.some(l => !one.urls[l.code]) && one.urls[article.sourceLang]) {
        setTimeout(() => void fillLinks(start + i), 50);
      }
    });
  };
  const addArticles = (items: { id: number; title: string; urls: Record<string, string> }[]) => {
    const added = items.filter(one => !brief.links.some(l => l.article === one.id))
      .map(one => ({ name: one.title, urls: { ...one.urls }, article: one.id }));
    if (added.length) setBrief(prev => ({ ...prev, links: [...prev.links, ...added] }));
  };

  return (
    <>
      <div className="modal-body ar-brief">
        <div className="ar-cols">
          <div className="ar-col">
            <section className="ar-step">
              <div className="ar-step-head">
                <span className="ar-step-n">1</span>
                <div>
                  <h3>Téma</h3>
                  <p>O čem článek je a pro koho. Čím konkrétnější, tím méně obecných řečí.</p>
                </div>
              </div>
              <div className="ar-field">
                <div className="ar-field-head">
                  <span>Název článku</span>
                  <Seg small value={titleFixed ? 'fixed' : 'free'} label="Co AI smí s názvem"
                    onChange={v => setTitleFixed(v === 'fixed')}
                    options={[
                      { id: 'free', label: 'AI může vylepšit', tip: 'Název je návrh — AI ho smí upravit pro vyhledávání' },
                      { id: 'fixed', label: 'Přesně', tip: 'Název se použije doslova, do dalších jazyků se jen přeloží' }
                    ]} />
                </div>
                <input value={title} onChange={e => setTitle(e.target.value)}
                  placeholder="Např. Jak vybrat motýlka na svatbu" />
              </div>
              <label className="ar-field">
                <span>O čem má článek být</span>
                <textarea rows={4} value={topic} onChange={e => setTopic(e.target.value)}
                  placeholder="Pro koho je (ženich, tatínek s malým synem…), při jaké příležitosti, na co se zaměřit, čemu se vyhnout." />
              </label>
              <label className="ar-field">
                <span>Z naší praxe <em className="ar-optional">nepovinné, ale nejcennější</em></span>
                <textarea rows={3} value={brief.experience ?? ''} onChange={e => patchBrief({ experience: e.target.value })}
                  placeholder="Co víte jen vy: co zákazníci nejčastěji řeší, co se osvědčilo, jaké chyby vídáte, čím se vaše výrobky liší." />
                <small className="ig-muted">
                  Zkušenost z první ruky je to, čím se článek liší od textů, které umí napsat kdokoli. Google i AI vyhledávače ji hledají.
                </small>
              </label>
              <div className="ar-field">
                <div className="ar-field-head">
                  <span>Vyhledávané výrazy</span>
                  <button className="btn ghost small" onClick={analyse} disabled={!!working}>
                    {working === 'terms' ? <span className="spinner-inline" /> : <Icon name="search" size={12} />}
                    {terms ? 'Najít znovu' : 'Najít'}
                  </button>
                </div>
                <textarea rows={terms ? 5 : 2} value={terms} onChange={e => setTerms(e.target.value)}
                  placeholder="Zatím nic — tlačítko Najít nechá AI navrhnout, co lidé k tématu hledají." />
                <small className="ig-muted">Hlavní výraz patří do názvu a úvodu, otázky do FAQ. Dá se přepsat — AI se drží toho, co je tady.</small>
              </div>
            </section>

            <section className="ar-step">
              <div className="ar-step-head">
                <span className="ar-step-n">2</span>
                <div>
                  <h3>Produkty</h3>
                  <p>Na co má článek čtenáře dovést. Adresa se v každém jazyce vezme z produktové databáze.</p>
                </div>
                <div className="ar-sec-head">
                  <button className="btn ghost" onClick={() => setPicker(true)}>
                    <Icon name="plus" size={13} /> Vybrat z feedu
                  </button>
                </div>
              </div>
              {products.length === 0 && <div className="ar-empty-line">Zatím žádné produkty.</div>}
              <div className="ar-prods">
                {products.map(p => (
                  <div key={p.code} className="ar-prod">
                    {p.image
                      ? <img src={p.image} alt="" />
                      : <span className="ar-prod-noimg"><Icon name="bag" size={14} /></span>}
                    <div className="ar-prod-main">
                      <b>{p.title}</b>
                      <small className="ig-muted">
                        {p.code} <StockTag stock={p.stock} availability={p.availability} />
                      </small>
                    </div>
                    <button className="icon-btn ar-del" data-tip="Odebrat produkt z článku"
                      onClick={() => patchBrief({ products: brief.products.filter(c => c !== p.code) })}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                ))}
              </div>
              {products.length > 0 && (
                <div className="ar-media-opts ar-prod-opts">
                  <label className="ar-switch inline">
                    <input type="checkbox" checked={brief.includeProductImages}
                      onChange={e => patchBrief({ includeProductImages: e.target.checked })} />
                    <span><b>Vložit i fotky produktů</b></span>
                  </label>
                  {brief.includeProductImages && (
                    <>
                      <div className="ar-opt">
                        <span>Velikost</span>
                        <Seg small value={brief.productSize} onChange={v => patchBrief({ productSize: v })} label="Velikost fotek produktů"
                          options={[{ id: 'small', label: 'Malá' }, { id: 'medium', label: 'Střední' }, { id: 'large', label: 'Velká' }]} />
                      </div>
                      <div className="ar-opt">
                        <span>Umístění</span>
                        <Seg small value={brief.productLayout} onChange={v => patchBrief({ productLayout: v })} label="Umístění fotek produktů"
                          options={[{ id: 'block', label: 'Na střed' }, { id: 'left', label: 'Vlevo' }, { id: 'right', label: 'Vpravo' }]} />
                      </div>
                    </>
                  )}
                </div>
              )}
              {/* Vzhledy z kabiny (30. 12.): z produktů článku na model, do článku karta s tlačítkem */}
              <ArticleLooks brief={brief} patchBrief={patchBrief} toast={toast} />
            </section>

            <section className="ar-step">
              <div className="ar-step-head">
                <span className="ar-step-n">3</span>
                <div>
                  <h3>Odkazy v článku</h3>
                  <p>Kategorie e-shopu a související články. Adresy ve všech jazycích doplní aplikace sama.</p>
                </div>
                <div className="ar-sec-head">
                  <button className="btn ghost" onClick={() => setCatPicker(true)}>
                    <Icon name="layers" size={13} /> Kategorie
                  </button>
                  <button className="btn ghost" onClick={() => setArtPicker(true)}>
                    <Icon name="fileText" size={13} /> Článek
                  </button>
                  <button className="btn ghost" onClick={() => patchBrief({ links: [...brief.links, { name: '', urls: {} }] })}>
                    <Icon name="link" size={13} /> Vlastní
                  </button>
                </div>
              </div>
              {brief.links.length === 0 && (
                <div className="ar-empty-line">
                  Zatím žádné. Odkaz na kategorii pomáhá čtenáři vybrat a vyhledávači pochopit, kam článek patří.
                </div>
              )}
              {brief.links.map((link, index) => (
                <div key={index} className="ar-blink">
                  <div className="ar-blink-head">
                    <span className={`ar-blink-kind ${link.category ? 'cat' : link.article ? 'art' : ''}`}>
                      {link.category ? 'Kategorie' : link.article ? 'Článek' : 'Odkaz'}
                    </span>
                    <input value={link.name} placeholder="O čem stránka je (podle toho AI napíše text odkazu)"
                      onChange={e => setLink(index, { ...link, name: e.target.value })} />
                    {link.category && <span className="ig-muted ar-blink-code">{link.category}</span>}
                    <button className="icon-btn" data-tip="Dohledat adresy na ostatních trzích"
                      disabled={linkBusy === index} onClick={() => void fillLinks(index, true)}>
                      {linkBusy === index ? <span className="spinner-inline" /> : <Icon name="globe" size={14} />}
                    </button>
                    <button className="icon-btn ar-del" data-tip="Odebrat odkaz"
                      onClick={() => patchBrief({ links: brief.links.filter((_, i) => i !== index) })}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                  <div className="ar-blink-urls">
                    {langs.map(lang => {
                      const guessed = linkVia[`${index}:${lang.code}`];
                      const value = link.urls[lang.code] ?? '';
                      return (
                        <label key={lang.code} className={`${guessed === 'domain' ? 'guess' : ''} ${value ? '' : 'empty'}`}
                          title={guessed === 'domain'
                            ? 'Tuhle adresu aplikace nezná — jen vyměnila doménu. Ověř ji.'
                            : guessed === 'page' ? 'Přečteno z přepínače jazyků na té stránce'
                              : guessed ? 'Dohledáno v mapě adres' : ''}>
                          <span>{lang.code.toUpperCase()}</span>
                          <input value={value} placeholder={lang.code === article.sourceLang ? 'https://…' : 'doplní se samo'}
                            onBlur={() => { if (lang.code === article.sourceLang) void fillLinks(index); }}
                            onChange={e => setLink(index, { ...link, urls: { ...link.urls, [lang.code]: e.target.value.trim() } })} />
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </section>

            <section className={`ar-step ${dropKind === 'image' ? 'drop' : ''}`} {...dropProps('image')}>
              {dropKind === 'image' && <div className="ar-drop-hint"><Icon name="upload" size={18} /> Pusť fotky sem</div>}
              <div className="ar-step-head">
                <span className="ar-step-n">4</span>
                <div>
                  <h3>Obrázky</h3>
                  <p>
                    Fotka z počítače se převede do WebP a nahraje na e-shop — dá se sem i přetáhnout z Finderu.
                    První obrázek je náhled článku v seznamu (do textu se nedává) — hvězdičkou vybereš jiný.
                  </p>
                </div>
                <div className="ar-sec-head">
                  <button className="btn ghost" onClick={() => uploadMedia('image')} disabled={!!upload}>
                    {upload ? <><span className="spinner-inline" /> {upload}</>
                      : <><Icon name="upload" size={13} /> Nahrát z počítače</>}
                  </button>
                  <button className="btn ghost" onClick={() => patchBrief({
                    images: [...brief.images, { url: '', description: '', caption: '', captionMode: 'exact', size: 'auto', layout: 'block' }]
                  })}>
                    <Icon name="link" size={13} /> Adresa
                  </button>
                </div>
              </div>
              {unresolved.length > 0 && (
                <div className="md-warn">
                  <p>
                    <Icon name="alert" size={13} /> U těchhle souborů se nepodařilo přečíst adresu:
                    {' '}{unresolved.map(one => one.name).join(', ')}.
                  </p>
                  {/* Vysvětlení od aplikace — bez něj se nedá poznat, co se stalo */}
                  {unresolved.filter(one => one.note).map(one => (
                    <p key={one.name} className="ig-muted" style={{ marginTop: 4 }}>
                      <b>{one.name}:</b> {one.note}
                    </p>
                  ))}
                </div>
              )}
              {brief.images.length === 0 && <div className="ar-empty-line">Zatím žádné obrázky.</div>}
              {brief.images.map((img, index) => (
                <ImageCard key={index} img={img} listing={index === listingIndex}
                  onChange={next => setImage(index, next)}
                  onListing={() => patchBrief({
                    images: brief.images.map((it, i) => ({ ...it, isListing: i === index }))
                  })}
                  onRemove={() => patchBrief({ images: brief.images.filter((_, i) => i !== index) })} />
              ))}
            </section>

            {/*
              * Videa. Buď soubor nahraný na e-shop (webm/mp4), nebo odkaz na
              * YouTube — ten se vloží jako okno s videem. Kód se skládá
              * v aplikaci, ne v promptu: u videa na přesném zápisu záleží
              * a model by ho pokaždé napsal trochu jinak.
              */}
            <section className={`ar-step ${dropKind === 'video' ? 'drop' : ''}`} {...dropProps('video')}>
              {dropKind === 'video' && <div className="ar-drop-hint"><Icon name="upload" size={18} /> Pusť video sem</div>}
              <div className="ar-step-head">
                <span className="ar-step-n">5</span>
                <div>
                  <h3>Videa</h3>
                  <p>Vlastní video z počítače, nebo video z YouTube — stačí zkopírovat jeho adresu.</p>
                </div>
              </div>
              <div className="ar-video-add ar-sec-head">
                <button className="ar-video-src" onClick={() => uploadMedia('video')} disabled={!!upload}>
                  <Icon name="upload" size={18} />
                  <span>
                    <b>{upload ? upload : 'Nahrát z počítače'}</b>
                    <small>MP4 nebo MOV, nebo ho sem přetáhni — převede se a nahraje na e-shop</small>
                  </span>
                </button>
                <button className="ar-video-src" onClick={() => {
                  setFocusVideo((brief.videos ?? []).length);
                  patchBrief({
                    videos: [...(brief.videos ?? []), { url: '', description: '', caption: '', captionMode: 'exact', play: 'click', size: 'medium', layout: 'block' }]
                  });
                }}>
                  <Icon name="play" size={18} />
                  <span>
                    <b>Vložit z YouTube</b>
                    <small>Zkopíruj adresu videa (youtu.be/… nebo youtube.com/watch?v=…)</small>
                  </span>
                </button>
              </div>
              {(brief.videos ?? []).map((vid, index) => (
                <VideoCard key={index} vid={vid} autoFocus={focusVideo === index}
                  onChange={next => setVideo(index, next)}
                  onRemove={() => patchBrief({ videos: (brief.videos ?? []).filter((_, i) => i !== index) })} />
              ))}
            </section>
          </div>

          <div className="ar-side">
            <section className="ar-card">
              <h3>Jazyky</h3>
              {langs.map(lang => (
                <label key={lang.code} className="pt-check">
                  <input type="checkbox" checked={pick.includes(lang.code)}
                    onChange={e => setPick(prev => e.target.checked
                      ? [...prev, lang.code]
                      : prev.filter(c => c !== lang.code))} />
                  <span>{lang.label} ({lang.code.toUpperCase()})</span>
                </label>
              ))}

              {pick.length > 1 && (
                <div className="ar-mode">
                  {([
                    { id: 'translate' as const, label: 'Napsat jednou a přeložit',
                      hint: 'Stejná stavba i odkazy ve všech jazycích, zlomek ceny' },
                    { id: 'each' as const, label: 'Každý jazyk zvlášť',
                      hint: 'Text psaný na míru trhu, ale články si nejsou podobné' }
                  ]).map(item => (
                    <label key={item.id} className={`ar-mode-pick ${mode === item.id ? 'on' : ''}`}>
                      <input type="radio" name="ar-mode" checked={mode === item.id}
                        onChange={() => setMode(item.id)} />
                      <span>
                        <b>{item.label}</b>
                        <small>{item.hint}</small>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </section>

            <section className="ar-card">
              <h3>Délka</h3>
              <div className="ar-lengths">
                {lengths.map(item => (
                  <button key={item.words}
                    className={`ar-len ${wordCount === item.words ? 'on' : ''}`}
                    onClick={() => setWordCount(item.words)}>
                    <b>{item.label}</b>
                    <small>~{item.words} slov</small>
                  </button>
                ))}
              </div>
              <label className="ar-custom">
                <span>Vlastní</span>
                <input type="number" min={150} max={4000} step={50} value={wordCount}
                  onChange={e => setWordCount(Math.max(150, Number(e.target.value) || 600))} />
                <small>slov</small>
              </label>
              <p className="ig-muted ar-len-note">
                Délka se po napsání změří a text se podle potřeby zkrátí nebo dopíše.
              </p>
            </section>

            <KnowledgeCard value={knowledge} onChange={v => patchBrief({ knowledge: v })} onManage={onManageKnowledge} />

            <section className="ar-card">
              <div className="ar-sec-head">
                <h3>Pokyny pro AI</h3>
                <button className="btn ghost" onClick={() => setShowPrompt(v => !v)}>
                  <Icon name={showPrompt ? 'chevDown' : 'chevRight'} size={13} />
                  {showPrompt ? 'Skrýt' : 'Upravit'}
                </button>
              </div>
              {showPrompt ? (
                <textarea rows={10} value={prompt} onChange={e => setPrompt(e.target.value)}
                  placeholder="Prázdné = styl článků z Nastavení" />
              ) : (
                <p className="ig-muted">
                  {prompt ? 'Tento článek má vlastní pokyny.' : 'Použije se styl článků z Nastavení.'}
                </p>
              )}
            </section>
          </div>
        </div>
      </div>

      <div className="modal-foot">
        <button className="btn ghost" onClick={saveOnly} disabled={!briefDirty}>
          <Icon name="save" size={13} /> Uložit zadání
        </button>
        <span className="ig-muted ar-autosave">
          {briefDirty ? 'ukládám…' : savedAt ? 'zadání uloženo' : ''}
        </span>
        <span style={{ flex: 1 }} />
        {hasText && (
          <>
            <button className="btn ghost" onClick={translate} disabled={busy || !!working}>
              {working === 'translate' ? <span className="spinner-inline" /> : <Icon name="globe" size={13} />}
              Přeložit do chybějících
            </button>
            <button className="btn ghost" onClick={() => generate(true)} disabled={busy || !!working}>
              <Icon name="refresh" size={13} /> Napsat znovu
            </button>
          </>
        )}
        <button className="btn primary" onClick={() => generate(false)} disabled={busy || !!working}>
          {working === 'generate' ? <span className="spinner-inline" /> : <Icon name="sparkles" size={14} />}
          {hasText ? 'Dopsat chybějící jazyky' : 'Napsat článek'}
        </button>
      </div>

      {picker && (
        <ProductPicker
          selected={brief.products}
          onClose={() => setPicker(false)}
          onChange={codes => patchBrief({ products: codes })}
        />
      )}
      {catPicker && (
        <CategoryPicker langs={langs} have={brief.links.map(l => l.category ?? '').filter(Boolean)}
          onAdd={addCategories} onClose={() => setCatPicker(false)} />
      )}
      {artPicker && (
        <ArticleLinkPicker exclude={article.id} have={brief.links.map(l => l.article ?? 0).filter(Boolean)}
          langs={langs} onAdd={addArticles} onClose={() => setArtPicker(false)} />
      )}
    </>
  );
}

/* ==================== Výběr produktů ==================== */

/**
 * Zásoba u produktu.
 *
 * Článek se píše na týdny dopředu a odkaz na vyprodaný kus posílá čtenáře
 * na stránku, kde si nic nekoupí. Nula proto svítí červeně, pár posledních
 * kusů oranžově — aby se vyprodaný produkt do článku nedostal omylem.
 */
function StockTag({ stock, availability }: { stock: number | null; availability?: string }) {
  if (stock === null || stock === undefined) {
    // Feed zásobu neuvádí; aspoň se ukáže, co o dostupnosti říká e-shop
    return availability ? <em className="ar-stock unknown">{availability}</em> : null;
  }
  const level = stock <= 0 ? 'out' : stock <= 3 ? 'low' : 'ok';
  return (
    <em className={`ar-stock ${level}`}>
      {stock <= 0 ? 'vyprodáno' : `${stock} ks`}
    </em>
  );
}


/** Hledání v produktové databázi — stejná data, ze kterých se překládá. */
function ProductPicker({ selected, onChange, onClose }: {
  selected: string[];
  onChange: (codes: string[]) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<PtransProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [picked, setPicked] = useState<string[]>(selected);
  /*
   * Vyprodané se dají schovat. Nezahazují se natvrdo: někdy se článek píše
   * právě na zboží, které se teprve naskladní, a schované řádky by to
   * znemožnily bez vysvětlení.
   */
  const [hideOut, setHideOut] = useState(true);

  useEffect(() => {
    setLoading(true);
    const timer = setTimeout(() => {
      api.ptrans.list({ search: query.trim() || undefined, state: 'all', limit: 40, offset: 0 })
        .then(page => setRows(page.rows))
        .catch(e => toast(e.message, 'error'))
        .finally(() => setLoading(false));
    }, 280);
    return () => clearTimeout(timer);
  }, [query, toast]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal ar-picker">
        <div className="modal-head">
          <div className="modal-title"><Icon name="bag" size={16} /> Produkty do článku</div>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose}><Icon name="x" size={16} /></button>
        </div>
        <div className="pt-filters">
          <div className="ig-search">
            <Icon name="search" size={14} />
            <input autoFocus value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Hledat název nebo kód" />
          </div>
          <label className="check-row">
            <input type="checkbox" checked={hideOut} onChange={e => setHideOut(e.target.checked)} />
            skrýt vyprodané
          </label>
          <span className="ig-muted">Vybráno {picked.length}</span>
        </div>
        <div className="modal-body ar-picker-body">
          {loading && rows.length === 0 && <div className="ig-muted">Načítám…</div>}
          {rows
            .filter(row => !hideOut || picked.includes(row.code) || row.stock === null || row.stock > 0)
            .map(row => {
            const on = picked.includes(row.code);
            return (
              <button key={row.code} className={`ar-pick ${on ? 'on' : ''}`}
                onClick={() => setPicked(prev => on ? prev.filter(c => c !== row.code) : [...prev, row.code])}>
                {row.image ? <img src={row.image} alt="" /> : <span className="ar-prod-noimg"><Icon name="bag" size={14} /></span>}
                <div className="ar-prod-main">
                  <b>{row.title}</b>
                  <small className="ig-muted">
                    {row.code} · {row.category} <StockTag stock={row.stock} availability={row.availability} />
                  </small>
                </div>
                {on && <Icon name="check" size={15} />}
              </button>
            );
          })}
        </div>
        <div className="modal-foot">
          <span style={{ flex: 1 }} />
          <button className="btn ghost" onClick={onClose}>Zrušit</button>
          <button className="btn primary" onClick={() => { onChange(picked); onClose(); }}>
            <Icon name="check" size={13} /> Použít ({picked.length})
          </button>
        </div>
      </div>
    </div>
  );
}

/* ==================== Text ==================== */

/**
 * Text článku po jazycích.
 *
 * Vlevo náhled, vpravo pole. Náhled je iframe se `sandbox`, protože článek
 * obsahuje inline styly a skripty se strukturovanými daty — a ty do rozhraní
 * aplikace nesmí zasahovat.
 */
export function ArticleTextPanel({ article, langs, busy, onChanged }: {
  article: ArticleDetail;
  langs: Lang[];
  busy: boolean;
  onChanged: () => void;
}) {
  const toast = useToast();
  const available = article.versions.filter(v => v.long);
  const [lang, setLang] = useState(available[0]?.lang ?? article.sourceLang);
  const [mode, setMode] = useState<'preview' | 'html' | 'seo'>('preview');
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  /** SEO kontrola — počítá se i z neuložených úprav, ať je vidět dopad hned */
  const [seo, setSeo] = useState<ArticleSeo | null>(null);

  useEffect(() => {
    const first = article.versions.find(v => v.long)?.lang ?? article.sourceLang;
    if (!article.versions.find(v => v.lang === lang && v.long)) setLang(first);
  }, [article.id, article.versions.length]);

  const version = article.versions.find(v => v.lang === lang);
  useEffect(() => { setDraft({}); }, [lang, article.id]);

  const value = (field: string, fallback: string) => draft[field] ?? fallback;
  const dirty = Object.keys(draft).length > 0;

  const draftKey = JSON.stringify(draft);
  useEffect(() => {
    if (!version?.long) { setSeo(null); return; }
    const timer = setTimeout(() => {
      api.articles.seo(article.id, lang, draft).then(setSeo).catch(() => setSeo(null));
    }, 450);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article.id, lang, draftKey, version?.updatedAt]);

  /** Přepnutí jazyka nesmí potichu zahodit rozepsané úpravy */
  const switchLang = (code: string) => {
    if (code === lang) return;
    if (dirty && !window.confirm('Máš neuložené úpravy. Zahodit je a přepnout jazyk?')) return;
    setLang(code);
  };

  const save = async () => {
    if (!version) return;
    setSaving(true);
    try {
      await api.articles.editVersion(article.id, lang, draft);
      setDraft({});
      toast('Uloženo');
      onChanged();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  /** Rovnou do e-shopu — export jen tohoto článku a otevření importu */
  const exportHere = async () => {
    if (dirty && !window.confirm('Neuložené úpravy se do exportu nedostanou. Pokračovat bez nich?')) return;
    setExporting(true);
    try {
      const result = await api.articles.export({ ids: [article.id], onlyReady: false });
      if (!result) return;
      toast(`Uloženo do XML (${result.versions} jazykových verzí)`);
      if (result.opened) toast(result.opened.note, result.opened.filled ? 'info' : 'error');
      // Kategorie bez kódu (hlavní stránka) — e-shop ji sám vyváží jen s názvem
      if (result.bezKodu?.length) {
        toast(`Zařazení: ${result.bezKodu.join(', ')} jde bez kódu, stejně jako ho vyváží e-shop. Po importu zkontroluj, že je článek i tam.`);
      }
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setExporting(false);
    }
  };

  const translateHere = async () => {
    if (version?.state === 'manual'
      && !window.confirm(`${lang.toUpperCase()} má ruční úpravy. Přeložit znovu a přepsat je?`)) return;
    try {
      const result = await api.articles.translate(article.id, [lang], true);
      if (result.errors.length) toast(result.errors.join(' · '), 'error');
      else toast('Přeloženo');
      onChanged();
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  if (!version || !version.long) {
    return (
      <div className="modal-body">
        <div className="ar-empty">
          <Icon name="pen" size={28} />
          <b>Tenhle jazyk zatím text nemá</b>
          <p className="ig-muted">
            V zadání ho vyber a dej „Napsat článek", nebo článek přelož ze zdrojového jazyka.
          </p>
          {available.length > 0 && (
            <button className="btn primary" onClick={translateHere} disabled={busy}>
              <Icon name="globe" size={13} /> Přeložit do {lang.toUpperCase()}
            </button>
          )}
        </div>
      </div>
    );
  }

  const html = value('long', version.long);
  // Jako v hlavním procesu — JSON-LD a styly nejsou slova
  const words = html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').split(/\s+/).filter(Boolean).length;
  const lengthOff = Math.abs(words - article.wordCount) > article.wordCount * 0.35;
  const seoTitle = value('seo_title', version.seo_title);
  const seoDesc = value('seo_desc', version.seo_desc);
  /** Barva počítadla: v doporučeném rozsahu zelená, mimo oranžová, přes strop červená */
  const meter = (n: number, min: number, max: number) => n === 0 || n > max ? 'bad' : n < min ? 'warn' : 'good';
  const tone = seo ? (seo.skore >= 85 ? 'good' : seo.skore >= 65 ? 'warn' : 'bad') : '';

  return (
    <>
      <div className="pt-filters ar-text-bar">
        <div className="ig-seg">
          {langs.map(item => {
            const has = article.versions.find(v => v.lang === item.code && v.long);
            return (
              <button key={item.code} className={lang === item.code ? 'active' : ''}
                onClick={() => switchLang(item.code)}
                data-tip={has ? undefined : 'Zatím bez textu'}>
                {item.code.toUpperCase()}{has ? '' : ' ·'}
              </button>
            );
          })}
        </div>
        <div className="ig-seg">
          <button className={mode === 'preview' ? 'active' : ''} onClick={() => setMode('preview')}>Náhled</button>
          <button className={mode === 'html' ? 'active' : ''} onClick={() => setMode('html')}>HTML</button>
          <button className={mode === 'seo' ? 'active' : ''} onClick={() => setMode('seo')}
            data-tip="Jak článek uvidí Google a AI — kontrola a strukturovaná data">SEO a AI</button>
        </div>
        {seo && (
          <button className={`ar-seo-score ${tone}`} onClick={() => setMode('seo')}
            data-tip={`${seo.body.filter(b => b.uroven === 'chyba' || b.uroven === 'pozor').length} věcí k opravě · ${seo.body.filter(b => b.uroven === 'tip').length} tipů`}>
            SEO {seo.skore}
          </button>
        )}
        <span className={`ar-words ${lengthOff ? 'off' : ''}`}
          data-tip={`Zadaná délka byla ${article.wordCount} slov`}>
          {words} slov
        </span>
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={translateHere} disabled={busy}>
          <Icon name="refresh" size={13} /> Přeložit znovu
        </button>
      </div>

      <div className="modal-body ar-text">
        <div className="ar-text-fields">
          <label className="pt-block">
            <span>Název</span>
            <input value={value('title', version.title)}
              onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} />
          </label>
          <label className="pt-block">
            <span>Krátký popis (do výpisu)</span>
            <textarea rows={2} value={value('short', version.short)}
              onChange={e => setDraft(d => ({ ...d, short: e.target.value }))} />
          </label>
          <div className="field-grid">
            <label>
              <span>SEO titulek</span>
              <input value={value('seo_title', version.seo_title)}
                onChange={e => setDraft(d => ({ ...d, seo_title: e.target.value }))} />
              <small className={`ar-meter ${meter(seoTitle.length, 30, 60)}`}>{seoTitle.length} / 60 znaků</small>
            </label>
            <label>
              <span>SEO adresa</span>
              <input value={value('seo_url', version.seo_url)}
                onChange={e => setDraft(d => ({ ...d, seo_url: e.target.value }))} />
              <small>{seo?.snippet.url || `článek bude na /a/${value('seo_url', version.seo_url)}`}</small>
            </label>
          </div>
          <label className="pt-block">
            <span>SEO popis</span>
            <textarea rows={2} value={value('seo_desc', version.seo_desc)}
              onChange={e => setDraft(d => ({ ...d, seo_desc: e.target.value }))} />
            <small className={`ar-meter ${meter(seoDesc.length, 120, 160)}`}>{seoDesc.length} / 155 znaků (ideálně 120–155)</small>
          </label>
        </div>

        {mode === 'seo' ? (
          <SeoView seo={seo} />
        ) : mode === 'html' ? (
          <textarea className="ar-html" value={html} spellCheck={false}
            onChange={e => setDraft(d => ({ ...d, long: e.target.value }))} />
        ) : (
          <iframe className="ar-preview" title="Náhled článku" sandbox="allow-same-origin"
            srcDoc={`<!doctype html><meta charset="utf-8"><base target="_blank">
              <style>body{margin:0;padding:18px;background:#fff}</style>${html}`} />
        )}
      </div>

      <div className="modal-foot">
        <span className="ig-muted">
          {version.state === 'translated' ? 'Přeloženo ze zdrojového jazyka'
            : version.state === 'imported' ? 'Načteno z e-shopu'
              : version.state === 'manual' ? 'Ručně upraveno' : 'Napsáno AI'}
        </span>
        <span style={{ flex: 1 }} />
        {dirty && <span className="ar-dirty">neuloženo</span>}
        <button className="btn ghost" onClick={exportHere} disabled={exporting || busy}
          data-tip="Uloží článek jako XML se strukturovanými daty a otevře import v administraci">
          {exporting ? <span className="spinner-inline" /> : <Icon name="upload" size={13} />} Do e-shopu
        </button>
        <button className="btn primary" onClick={save} disabled={!dirty || saving}>
          {saving ? <span className="spinner-inline" /> : <Icon name="save" size={13} />} Uložit změny
        </button>
      </div>
    </>
  );
}

/**
 * SEO a AI — jak článek uvidí vyhledávač.
 *
 * Nahoře náhled výsledku ve vyhledávání (titulek, adresa, popis), pod ním
 * co opravit a dole strukturovaná data, která půjdou s exportem. Data se
 * neskládají z textu modelu, ale z toho, co aplikace ví jistě.
 */
function SeoView({ seo }: { seo: ArticleSeo | null }) {
  if (!seo) return <div className="ar-seo"><span className="spinner-inline" /> Kontroluji…</div>;
  const order = { chyba: 0, pozor: 1, tip: 2, ok: 3 } as const;
  const body = [...seo.body].sort((a, b) => order[a.uroven] - order[b.uroven]);
  const cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
  return (
    <div className="ar-seo">
      <section>
        <h4>Ve vyhledávání</h4>
        <div className="ar-serp">
          <div className="ar-serp-url">{seo.snippet.url.replace(/^https?:\/\//, '').replace(/\//g, ' › ')}</div>
          <div className="ar-serp-title">{cut(seo.snippet.titulek || '(bez titulku)', 62)}</div>
          <div className="ar-serp-desc">{cut(seo.snippet.popis || 'Bez popisu — Google vybere kus textu sám.', 158)}</div>
        </div>
        {seo.hlavni && <p className="ig-muted">Hlavní vyhledávaný výraz: <b>{seo.hlavni}</b></p>}
      </section>
      <section>
        <h4>Kontrola</h4>
        <ul className="ar-seo-list">
          {body.map((b, i) => (
            <li key={i} className={b.uroven}>
              <Icon name={b.uroven === 'ok' ? 'check' : b.uroven === 'tip' ? 'sparkles' : 'alert'} size={13} />
              <span>{b.text}</span>
            </li>
          ))}
        </ul>
      </section>
      {seo.faq.length > 0 && (
        <section>
          <h4>FAQ ve strukturovaných datech ({seo.faq.length})</h4>
          <ol className="ar-seo-faq">
            {seo.faq.map((f, i) => <li key={i}><b>{f.otazka}</b><span>{f.odpoved}</span></li>)}
          </ol>
        </section>
      )}
      {seo.data && (
        <section>
          <details>
            <summary>Strukturovaná data pro e-shop (JSON-LD)</summary>
            <p className="ig-muted">
              Přidají se při exportu na konec článku. Ověřit je po importu jde v nástroji Google
              „Test výsledků s rozšířenými funkcemi" — stačí do něj dát adresu článku.
            </p>
            <pre className="ar-seo-data">{seo.data}</pre>
          </details>
        </section>
      )}
    </div>
  );
}

/* ==================== Odkazy v článku ==================== */

/**
 * Odkazy v článku — automatická i ruční kontrola.
 *
 * Automatická kontrola umí říct jen to, že adresa nevrací 200. Neumí říct,
 * jestli odkaz míří tam, kam podle textu mířit má; a když e-shop pod náporem
 * dotazů neodpoví, vypadá funkční odkaz jako rozbitý. Proto jsou tu vedle
 * sebe **seznam** a **článek** s očíslovanými odkazy: v článku je vidět
 * souvislost a kliknutím se cíl otevře v prohlížeči, což je nejrychlejší
 * způsob, jak si ověřit, že je to opravdu ten produkt.
 *
 * Stavy jsou tři, ne dva. „Nepodařilo se ověřit" znamená, že o odkazu nevíme
 * nic — ne že je vadný. Automatická oprava se u něj proto nenabízí.
 */
export function ArticleLinksPanel({ article, langs, onChanged }: {
  article: ArticleDetail;
  langs: Lang[];
  onChanged: () => void;
}) {
  const toast = useToast();
  const [lang, setLang] = useState(article.versions.find(v => v.long)?.lang ?? article.sourceLang);
  const [review, setReview] = useState<ArticleReview | null>(null);
  const [mode, setMode] = useState<'list' | 'article'>('list');
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try { setReview(await api.articles.review(article.id, lang)); }
    catch (e: any) { toast(e.message, 'error'); }
  }, [article.id, lang, toast]);

  useEffect(() => { load(); }, [load]);

  const check = async () => {
    setChecking(true);
    try {
      const rows = await api.articles.check({ articleIds: [article.id], langs: [lang] });
      await load();
      const bad = rows.filter(row => !row.unverified).length;
      const unknown = rows.length - bad;
      toast(bad || unknown
        ? `${bad} vadných${unknown ? `, ${unknown} se nepodařilo ověřit` : ''}`
        : 'Všechny odkazy fungují');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setChecking(false);
    }
  };

  const fix = async (url: string, to: string) => {
    setBusy(url);
    try {
      await api.articles.fix(article.id, lang, url, to);
      await load();
      onChanged();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const dismiss = async (url: string) => {
    setBusy(url);
    try {
      await api.articles.dismissLink(article.id, lang, url);
      await load();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const links = review?.links ?? [];
  const broken = links.filter(link => link.status !== null && !link.unverified);
  const unknown = links.filter(link => link.unverified);

  return (
    <>
      <div className="pt-filters">
        <div className="ig-seg">
          {langs.map(item => (
            <button key={item.code} className={lang === item.code ? 'active' : ''}
              onClick={() => setLang(item.code)}>{item.code.toUpperCase()}</button>
          ))}
        </div>
        <div className="ig-seg">
          <button className={mode === 'list' ? 'active' : ''} onClick={() => setMode('list')}>Seznam</button>
          <button className={mode === 'article' ? 'active' : ''} onClick={() => setMode('article')}>V článku</button>
        </div>
        <span className="ig-muted">
          {links.length} odkazů
          {broken.length ? ` · ${broken.length} vadných` : ''}
          {unknown.length ? ` · ${unknown.length} neověřených` : ''}
        </span>
        <span style={{ flex: 1 }} />
        <button className="btn primary" onClick={check} disabled={checking}>
          {checking ? <span className="spinner-inline" /> : <Icon name="link" size={13} />}
          Zkontrolovat
        </button>
      </div>

      {mode === 'article' ? (
        <div className="modal-body ar-review">
          <p className="ig-muted">
            Odkazy jsou v textu očíslované a obarvené podle poslední kontroly. Kliknutím
            se cíl otevře v prohlížeči — je to nejrychlejší způsob, jak ověřit, že vede
            tam, kam má.
          </p>
          <iframe className="ar-preview" title="Článek s odkazy" sandbox="allow-same-origin allow-popups"
            srcDoc={`<!doctype html><meta charset="utf-8"><base target="_blank">
              <style>
                body{margin:0;padding:18px;background:#fff;font-family:-apple-system,system-ui,sans-serif}
                a[data-tone]{border-bottom:2px solid transparent}
                a[data-tone="ok"]{border-color:#2f9e6e}
                a[data-tone="bad"]{border-color:#e5484d;background:rgba(229,72,77,0.08)}
                a[data-tone="unknown"]{border-color:#d99a1b;background:rgba(217,154,27,0.10)}
                sup.lnk{font-size:10px;padding:0 3px;color:#666;font-weight:700}
              </style>${review?.html ?? ''}`} />
        </div>
      ) : (
        <div className="modal-body ar-links">
          {links.length === 0 && <div className="ig-muted">Článek zatím neodkazuje nikam.</div>}
          {links.map(link => {
            const tone = link.unverified ? 'unknown' : link.status !== null ? 'bad' : 'ok';
            return (
              <div key={link.index} className={`ar-link ${tone === 'ok' ? '' : tone}`}>
                <span className="ar-linknum">{link.index}</span>
                {tone === 'ok'
                  ? <span className="ar-status ok"><Icon name="check" size={12} /></span>
                  : <span className={`ar-status ${tone === 'unknown' ? 'warn' : 'bad'}`}>
                      {link.status ?? '?'}
                    </span>}
                <div className="ar-broken-main">
                  <div className="ar-broken-url">{link.url}</div>
                  <div className="ig-muted">
                    {link.text ? `„${link.text}"` : 'bez textu'}
                    {link.note ? ` · ${link.note}` : ''}
                  </div>
                  {link.suggestion && (
                    <div className="ar-fix"><Icon name="chevRight" size={12} /> <code>{link.suggestion}</code></div>
                  )}
                </div>
                {link.suggestion && (
                  <button className="btn ghost" disabled={busy === link.url}
                    onClick={() => fix(link.url, link.suggestion!)}>
                    <Icon name="check" size={13} /> Opravit
                  </button>
                )}
                {tone !== 'ok' && (
                  <button className="btn ghost" disabled={busy === link.url}
                    data-tip="Odkaz je ve skutečnosti v pořádku — vyřadit ho z hlášení"
                    onClick={() => dismiss(link.url)}>
                    <Icon name="x" size={13} /> Je v pořádku
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
