/**
 * Plány kampaní a publika — přehledně, pro člověka, který není PPC specialista.
 *
 * Patrik (2. 12.): „všechno by to mělo v aplikaci/poradci být hezky
 * vizuálně ukázáno s důrazem na UX, aby bylo vše přehledné a jasné,
 * intuitivní". Karta plánu se čte shora dolů jako příběh: co a proč
 * (shrnutí), kdy (časová osa), kolik to stojí a co to má vynést (čtyři
 * čísla), kam jdou peníze (pruh podle systémů), co se bude prodávat
 * (produkty), co poradce oproti zadání změnil a proč, a pak jednotlivé
 * kampaně s náhledem reklamy. Dole jedno hlavní tlačítko.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AdsAudienceState, AdsCampaignPlan, AdsPlanCampaign } from '@shared/ads';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';

const kc = (n: number) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`;
const datum = (d: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  return y ? `${dd}. ${m}.` : d;
};
const dnuMezi = (a: string, b: string) => Math.max(1, Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 86_400_000) + 1);
const dnes = () => new Date().toISOString().slice(0, 10);

export const SYSTEM: Record<string, { name: string; color: string }> = {
  google: { name: 'Google', color: '#4285f4' },
  sklik: { name: 'Sklik', color: '#cc0000' },
  meta: { name: 'Meta', color: '#14a38b' },
  ga4: { name: 'Google Analytics', color: '#f9ab00' }
};

const TYP: Record<string, string> = {
  shopping: 'Nákupy (produkty s cenou a fotkou)',
  search: 'Vyhledávání (textové reklamy)',
  'meta-sales': 'Facebook a Instagram — prodej',
  'meta-remarketing': 'Facebook a Instagram — připomenutí',
  'sklik-search': 'Seznam — vyhledávání'
};

const STAV: Record<string, { label: string; cls: string }> = {
  draft: { label: 'Návrh ke schválení', cls: 'draft' },
  preparing: { label: 'Připravuje se…', cls: 'busy' },
  ready: { label: 'Připraveno, čeká na start', cls: 'ready' },
  running: { label: 'Běží', cls: 'running' },
  done: { label: 'Skončilo', cls: 'done' },
  partial: { label: 'Připraveno s chybami', cls: 'warn' },
  failed: { label: 'Nepovedlo se', cls: 'bad' },
  dismissed: { label: 'Zahozeno', cls: 'done' },
  cancelled: { label: 'Zrušeno', cls: 'done' }
};

const STAV_KAMPANE: Record<string, string> = {
  planned: 'v plánu', ready: 'připravená (stojí)', running: 'běží', ended: 'skončila', failed: 'chyba', skipped: 'vynechaná'
};

const AUD_DRUH: Record<string, string> = {
  cart: 'Košík bez nákupu', viewers: 'Prohlíželi produkty', visitors: 'Návštěvníci webu', buyers: 'Zákazníci', lookalike: 'Podobní zákazníkům'
};

/** Náhled reklamy tak, jak ji člověk uvidí v Googlu / Seznamu / na Facebooku. */
function AdPreview({ k, plan }: { k: AdsPlanCampaign; plan: AdsCampaignPlan }) {
  const domena = (() => { try { return new URL(k.finalUrl).host.replace(/^www\./, ''); } catch { return 'quentino.cz'; } })();
  if (k.type === 'search' || k.type === 'sklik-search') {
    return (
      <div className="pl-ad pl-ad-search">
        <span className="pl-ad-sponsor">Sponzorováno · {domena}</span>
        <b className="pl-ad-title">{k.headlines.slice(0, 3).join(' | ')}</b>
        <span className="pl-ad-desc">{k.descriptions.slice(0, 2).join(' ')}</span>
      </div>
    );
  }
  if (k.type === 'shopping') {
    return (
      <div className="pl-ad pl-ad-shop">
        {plan.products.sample.slice(0, 4).map(p => (
          <div key={p.code} className="pl-ad-shop-item">
            {p.image ? <img src={p.image} alt="" loading="lazy" /> : <span className="pl-ad-noimg" />}
            <span>{p.title}</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="pl-ad pl-ad-meta">
      <div className="pl-ad-meta-head"><span className="pl-ad-avatar">Q</span><b>Quentino</b><span className="muted">Sponzorováno</span></div>
      {k.primaryText && <p>{k.primaryText}</p>}
      <div className="pl-ad-carousel">
        {plan.products.sample.slice(0, 3).map(p => (
          <div key={p.code} className="pl-ad-card">
            {p.image ? <img src={p.image} alt="" loading="lazy" /> : <span className="pl-ad-noimg" />}
            <span>{p.title}</span>
            <em>Nakoupit</em>
          </div>
        ))}
      </div>
    </div>
  );
}

function CampaignRow({ k, plan, draft, onBudget, onToggle }: {
  k: AdsPlanCampaign; plan: AdsCampaignPlan; draft: boolean;
  onBudget: (v: number) => void; onToggle: (skip: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [budget, setBudget] = useState(String(k.budgetDay));
  useEffect(() => setBudget(String(k.budgetDay)), [k.budgetDay]);
  const skipped = k.status === 'skipped';
  const sys = SYSTEM[k.system];
  return (
    <div className={`pl-camp ${!k.supported ? 'unsupported' : ''} ${skipped ? 'skipped' : ''}`} style={{ ['--sys' as any]: sys.color }}>
      <div className="pl-camp-head" onClick={() => setOpen(o => !o)}>
        <span className="pl-sys" style={{ background: sys.color }}>{sys.name}</span>
        <div className="pl-camp-name">
          <b>{k.name}</b>
          <span className="muted">{TYP[k.type] ?? k.type}{k.role ? ` · ${k.role}` : ''}</span>
        </div>
        <div className="pl-camp-budget" onClick={e => e.stopPropagation()}>
          {draft && k.supported && !skipped ? (
            <label data-tip="Denní rozpočet bez DPH — přepiš a klikni jinam">
              <input type="number" min={1} value={budget} onChange={e => setBudget(e.target.value)}
                onBlur={() => { const v = Math.round(Number(budget)); if (v > 0 && v !== k.budgetDay) onBudget(v); else setBudget(String(k.budgetDay)); }} />
              <span>Kč/den</span>
            </label>
          ) : <b>{kc(k.budgetDay)}<span className="muted"> /den</span></b>}
          {k.troas > 0 && <span className="muted pl-troas" data-tip="Cílová návratnost: kolik korun obratu má přinést 1 Kč za reklamu">cíl {Math.round(k.troas * 100)} %</span>}
        </div>
        {draft && k.supported && (
          <label className="pl-switch" onClick={e => e.stopPropagation()} data-tip={skipped ? 'Kampaň se nezaloží — klikni pro zapnutí' : 'Vynechat tuhle kampaň'}>
            <input type="checkbox" checked={!skipped} onChange={e => onToggle(!e.target.checked)} /><i />
          </label>
        )}
        {!draft && <span className={`pl-chip ${k.status}`}>{STAV_KAMPANE[k.status] ?? k.status}</span>}
        <Icon name={open ? 'minus' : 'plus'} size={13} />
      </div>
      {k.why && <p className="pl-camp-why">{k.why}</p>}
      {!k.supported && <p className="pl-camp-note"><Icon name="alert" size={12} /> {k.note || 'Tuhle kampaň aplikace sama nezaloží.'}</p>}
      {k.error && <p className="pl-camp-note bad"><Icon name="alert" size={12} /> {k.error}</p>}
      {open && (
        <div className="pl-camp-detail">
          <AdPreview k={k} plan={plan} />
          {!!k.keywords.length && (
            <div className="pl-kw">
              <span className="muted">Klíčová slova</span>
              <div>{k.keywords.map(w => <em key={w.text} data-tip={w.match === 'EXACT' ? 'přesná shoda' : w.match === 'PHRASE' ? 'frázová shoda' : 'volná shoda'}>{w.match === 'EXACT' ? `[${w.text}]` : w.match === 'PHRASE' ? `„${w.text}"` : w.text}</em>)}</div>
            </div>
          )}
          {!!k.negatives.length && (
            <div className="pl-kw neg">
              <span className="muted">Nezobrazovat na</span>
              <div>{k.negatives.map(w => <em key={w}>−{w}</em>)}</div>
            </div>
          )}
          {k.audience && <div className="pl-kw"><span className="muted">Publikum</span><div><em>{plan.audiences.find(a => a.key === k.audience)?.name ?? k.audience}</em></div></div>}
        </div>
      )}
    </div>
  );
}

/** Karta plánu kampaní — v poradci pod odpovědí i v záložce Plány. */
export function PlanCard({ plan: initial, onChanged }: { plan: AdsCampaignPlan; onChanged?: (p: AdsCampaignPlan) => void }) {
  const toast = useToast();
  const [plan, setPlan] = useState(initial);
  const [busy, setBusy] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  useEffect(() => setPlan(initial), [initial]);
  useEffect(() => api.on('ads:changed', (p: any) => {
    if (p?.plan === plan.id || p?.plans) api.ads.plan(plan.id).then(next => { if (next) setPlan(next); }).catch(() => {});
  }), [plan.id]);

  const draft = plan.status === 'draft';
  const stav = STAV[plan.status] ?? STAV.draft;
  const aktivni = plan.campaigns.filter(k => k.supported && k.status !== 'skipped');
  const podleSystemu = useMemo(() => {
    const m = new Map<string, number>();
    for (const k of aktivni) m.set(k.system, (m.get(k.system) ?? 0) + k.budgetDay);
    return [...m.entries()];
  }, [aktivni]);
  const naDen = aktivni.reduce((a, k) => a + k.budgetDay, 0);
  const dnu = dnuMezi(plan.start, plan.end);
  const uplynulo = plan.start > dnes() ? 0 : Math.min(dnu, dnuMezi(plan.start, dnes()));
  const roas = plan.forecast.cost > 0 ? plan.forecast.revenue / plan.forecast.cost : 0;

  const update = async (patch: Parameters<typeof api.ads.planUpdate>[1]) => {
    try { const next = await api.ads.planUpdate(plan.id, patch); setPlan(next); onChanged?.(next); } catch (e: any) { toast(e.message, 'error'); }
  };
  const approve = async () => {
    setBusy('approve');
    try {
      const next = await api.ads.planApprove(plan.id);
      setPlan(next); onChanged?.(next);
      toast(next.status === 'failed' ? 'Plán se nepodařilo připravit — důvody jsou u kampaní.' : next.status === 'partial'
        ? 'Plán je připravený, ale něco se nepovedlo — podívej se ke kampaním.' : next.status === 'running'
          ? 'Hotovo — kampaně běží.' : `Hotovo — kampaně jsou připravené a zapnou se ${datum(next.start)}.`, next.status === 'failed' ? 'error' : 'info');
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const cancel = async () => {
    setBusy('cancel');
    try { const next = await api.ads.planCancel(plan.id); setPlan(next); onChanged?.(next); setConfirmCancel(false); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };

  return (
    <article className={`pl-card ${stav.cls}`}>
      <header className="pl-head">
        <div>
          <span className={`pl-status ${stav.cls}`}>{busy === 'approve' ? 'Připravuje se…' : stav.label}</span>
          <h3>{plan.name}</h3>
          {plan.summary && <p className="pl-summary">{plan.summary}</p>}
        </div>
      </header>

      {/* Kdy */}
      <div className="pl-timeline" data-tip={`${dnu} dní`}>
        <div className="pl-timeline-bar"><i style={{ width: `${(uplynulo / dnu) * 100}%` }} /></div>
        <div className="pl-timeline-labels">
          <span><Icon name="play" size={11} /> {datum(plan.start)}</span>
          <span className="muted">{dnu} dní{plan.autoStart ? ' · zapne se samo' : ' · zapneš ručně'}</span>
          <span><Icon name="stop" size={11} /> {datum(plan.end)}</span>
        </div>
      </div>

      {/* Kolik a co z toho */}
      <div className="pl-kpis">
        <div><span>Rozpočet celkem</span><b>{kc(plan.forecast.cost)}</b><em>{kc(naDen)} denně</em></div>
        <div><span>Očekávaný obrat</span><b>{kc(plan.forecast.revenue)}</b><em>{roas ? `${Math.round(roas * 100)} % z nákladů` : '—'}</em></div>
        <div className={plan.forecast.profit >= 0 ? 'good' : 'bad'}><span>Zisk po reklamě</span><b>{kc(plan.forecast.profit)}</b><em>odhad</em></div>
        <div><span>Objednávek</span><b>~{plan.forecast.orders}</b><em>za celé období</em></div>
      </div>
      <p className="pl-basis muted"><Icon name="brain" size={11} /> {plan.forecast.basis}</p>

      {/* Kam jdou peníze */}
      {naDen > 0 && (
        <div className="pl-split">
          <div className="pl-split-bar">
            {podleSystemu.map(([s, v]) => <i key={s} style={{ width: `${(v / naDen) * 100}%`, background: SYSTEM[s].color }} data-tip={`${SYSTEM[s].name}: ${kc(v)}/den`} />)}
          </div>
          <div className="pl-split-legend">
            {podleSystemu.map(([s, v]) => <span key={s}><i style={{ background: SYSTEM[s].color }} />{SYSTEM[s].name} {Math.round((v / naDen) * 100)} %</span>)}
          </div>
        </div>
      )}

      {/* Co se prodává */}
      <section className="pl-section">
        <h4><Icon name="bag" size={13} /> Produkty <span className="muted">{plan.products.count}</span></h4>
        <div className="pl-products">
          {plan.products.sample.map(p => (
            <div key={p.code} className="pl-prod" data-tip={`${p.title} (${p.code})`}>
              {p.image ? <img src={p.image} alt="" loading="lazy" /> : <span className="pl-ad-noimg" />}
            </div>
          ))}
          {plan.products.count > plan.products.sample.length && <div className="pl-prod more">+{plan.products.count - plan.products.sample.length}</div>}
        </div>
        <p className="muted small">
          {plan.products.categories.length ? `Kategorie: ${plan.products.categories.join(', ')}. ` : ''}
          {plan.products.history.cost > 0
            ? `Za posledních 90 dní v reklamách: ${kc(plan.products.history.cost)} → ${kc(plan.products.history.value)} obratu (${Math.round((plan.products.history.roas ?? 0) * 100)} %).`
            : 'Tyhle produkty zatím v reklamách neběžely.'}
        </p>
      </section>

      {/* Co poradce změnil */}
      {!!plan.changes.length && (
        <section className="pl-section pl-changes">
          <h4><Icon name="sparkles" size={13} /> Co doporučuji jinak než v zadání</h4>
          {plan.changes.map((c, i) => (
            <div key={i} className="pl-change">
              <div className="pl-change-arrow">{c.from && <s>{c.from}</s>}<b>{c.to}</b></div>
              <p>{c.why}</p>
            </div>
          ))}
        </section>
      )}

      {/* Kampaně */}
      <section className="pl-section">
        <h4><Icon name="megaphone" size={13} /> Kampaně <span className="muted">{aktivni.length}{plan.campaigns.length > aktivni.length ? ` z ${plan.campaigns.length}` : ''}</span></h4>
        {plan.campaigns.map(k => (
          <CampaignRow key={k.key} k={k} plan={plan} draft={draft}
            onBudget={v => void update({ campaigns: [{ key: k.key, budgetDay: v }] })}
            onToggle={skip => void update({ campaigns: [{ key: k.key, skip }] })} />
        ))}
      </section>

      {/* Publika */}
      {!!plan.audiences.length && (
        <section className="pl-section">
          <h4><Icon name="users" size={13} /> Publika</h4>
          <div className="pl-auds">
            {plan.audiences.map(a => (
              <div key={a.key} className={`pl-aud ${!a.supported || a.status === 'skipped' ? 'off' : ''}`} data-tip={a.note || a.error || a.why}>
                <span className="pl-sys small" style={{ background: SYSTEM[a.system].color }}>{SYSTEM[a.system].name}</span>
                <b>{AUD_DRUH[a.kind] ?? a.name}</b>
                <span className="muted">{a.days ? `${a.days} dní` : '1 %'}</span>
                {!draft && <span className={`pl-chip ${a.status}`}>{a.status === 'ready' ? 'hotovo' : STAV_KAMPANE[a.status] ?? a.status}</span>}
                {draft && a.supported && (
                  <label className="pl-switch small"><input type="checkbox" checked={a.status !== 'skipped'} onChange={e => void update({ audiences: [{ key: a.key, skip: !e.target.checked }] })} /><i /></label>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {!!plan.risks.length && (
        <section className="pl-section pl-risks">
          <h4><Icon name="alert" size={13} /> Na co si dát pozor</h4>
          <ul>{plan.risks.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </section>
      )}

      {!!plan.steps.length && (
        <section className="pl-section">
          <h4><Icon name="list" size={13} /> Co aplikace udělala</h4>
          <ol className="pl-steps">
            {plan.steps.map((s, i) => (
              <li key={i} className={s.ok ? 'ok' : 'bad'}>
                <Icon name={s.ok ? 'check' : 'x'} size={11} /> <span>{s.title}</span>
                {s.detail && <em>{s.detail}</em>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <footer className="pl-foot">
        {draft && (
          <>
            <label className="pl-auto">
              <input type="checkbox" checked={plan.autoStart} onChange={e => void update({ autoStart: e.target.checked })} />
              Zapnout kampaně samo {datum(plan.start)} a vypnout po {datum(plan.end)}
            </label>
            <span style={{ flex: 1 }} />
            <button className="btn ghost" disabled={!!busy} onClick={() => void cancel()}>Zahodit</button>
            <button className="btn primary pl-approve" disabled={!!busy || !aktivni.length} onClick={() => void approve()}
              data-tip="Aplikace označí produkty ve feedu, založí publika a kampaně — pozastavené do dne startu">
              {busy === 'approve' ? <span className="spin" /> : <Icon name="check" size={14} />} Schválit a připravit
            </button>
          </>
        )}
        {!draft && ['ready', 'running', 'partial'].includes(plan.status) && (
          confirmCancel ? (
            <>
              <span className="muted">Všechny kampaně plánu se pozastaví a produkty ztratí štítek.</span>
              <span style={{ flex: 1 }} />
              <button className="btn ghost" onClick={() => setConfirmCancel(false)}>Nechat běžet</button>
              <button className="btn danger" disabled={!!busy} onClick={() => void cancel()}>Ano, zrušit plán</button>
            </>
          ) : (
            <>
              <span className="muted small">Kampaně najdeš v účtech pod názvy výše — upravovat je můžeš i tam.</span>
              <span style={{ flex: 1 }} />
              <button className="btn ghost" onClick={() => setConfirmCancel(true)}>Zrušit plán</button>
            </>
          )
        )}
        {(plan.status === 'failed' || plan.status === 'partial') && (
          <button className="btn" disabled={!!busy} onClick={() => void approve()}>Zkusit nepovedené znovu</button>
        )}
      </footer>
    </article>
  );
}

/** Publika po systémech: co je, co chybí, a tlačítko na založení. */
export function AudiencesPanel() {
  const toast = useToast();
  const [rows, setRows] = useState<AdsAudienceState[] | null>(null);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    try { setRows(await api.ads.audiences()); } catch (e: any) { toast(e.message, 'error'); setRows([]); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  if (!rows) return <div className="pl-auds-panel"><span className="spin" /> Načítám publika…</div>;
  const systemy = ['ga4', 'meta', 'sklik'] as const;
  return (
    <div className="pl-auds-panel">
      <div className="pl-auds-intro">
        <h3><Icon name="users" size={15} /> Publika pro remarketing</h3>
        <p className="muted">Lidé, kteří už e-shop znají, kupují mnohem snáz. Publikum z Google Analytics se samo objeví v Google Ads;
          Meta a Sklik mají vlastní. Založit je nic nestojí — reklama na ně běží, až když je použije kampaň.</p>
      </div>
      <div className="pl-auds-grid">
        {systemy.map(s => {
          const list = rows.filter(r => r.system === s);
          const conn = list[0]?.connected;
          const err = list.find(r => r.error)?.error;
          return (
            <div key={s} className={`pl-auds-col ${conn ? '' : 'off'}`}>
              <div className="pl-auds-col-head"><span className="pl-sys" style={{ background: SYSTEM[s].color }}>{SYSTEM[s].name}</span>
                {!conn && <span className="muted small">nepřipojeno</span>}</div>
              {err && <p className="pl-camp-note bad small"><Icon name="alert" size={11} /> {err}</p>}
              {list.map(r => (
                <div key={r.kind} className={`pl-auds-row ${r.exists ? 'have' : ''}`} data-tip={r.why}>
                  <Icon name={r.exists ? 'check' : 'plus'} size={12} />
                  <span><b>{AUD_DRUH[r.kind]}</b><em>{r.days ? `${r.days} dní` : 'podobnost 1 %'}</em></span>
                  {!r.exists && conn && !err && (
                    <button className="btn small" disabled={!!busy} onClick={async () => {
                      setBusy(`${s}|${r.kind}`);
                      try { await api.ads.audienceCreate(s, r.kind); toast(`Publikum „${AUD_DRUH[r.kind]}" je založené.`, 'info'); await load(); }
                      catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
                    }}>{busy === `${s}|${r.kind}` ? <span className="spin" /> : 'Založit'}</button>
                  )}
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Záložka Plány: rozpracované nahoře, pak běžící a hotové; publika pod tím. */
export function PlansTab({ onAdvisor }: { onAdvisor: (q: string) => void }) {
  const toast = useToast();
  const [plans, setPlans] = useState<AdsCampaignPlan[] | null>(null);
  const load = useCallback(async () => { try { setPlans(await api.ads.plans()); } catch (e: any) { toast(e.message, 'error'); } }, [toast]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => api.on('ads:changed', (p: any) => { if (p?.plans) void load(); }), [load]);
  const poradi = ['draft', 'preparing', 'running', 'ready', 'partial', 'failed', 'done', 'cancelled'];
  const videt = (plans ?? []).filter(p => p.status !== 'dismissed')
    .sort((a, b) => poradi.indexOf(a.status) - poradi.indexOf(b.status) || (a.createdAt < b.createdAt ? 1 : -1));
  return (
    <div className="pl-tab">
      <div className="pl-tab-hero">
        <div>
          <h3>Plány kampaní</h3>
          <p className="muted">Napiš poradci, co chceš prodat a kdy — on navrhne kampaně napříč Googlem, Sklikem a Metou, ty to schválíš
            a aplikace všechno nastaví, v den startu zapne a po konci vypne.</p>
        </div>
        <div className="pl-tab-starters">
          {[
            ['Vánoce', 'Vymysli kampaň na Vánoce pro nejprodávanější dárky — Google, Sklik i Meta. Vyber produkty podle dat.'],
            ['Black Friday', 'Navrhni plán kampaní na Black Friday s produkty, které mají dost na skladě a dobrou marži.'],
            ['Remarketing', 'Nastav remarketing: publika z webu a kampaně, které připomenou košík a prohlížené produkty.']
          ].map(([t, q]) => (
            <button key={t} className="ad-starter" onClick={() => onAdvisor(q)}><b>{t}</b><span>{q}</span></button>
          ))}
        </div>
      </div>
      {plans === null ? <span className="spin" /> : !videt.length
        ? <p className="muted pl-empty">Zatím žádný plán — začni jedním z tlačítek nahoře nebo v Poradci.</p>
        : videt.map(p => <PlanCard key={p.id} plan={p} onChanged={() => void load()} />)}
      <AudiencesPanel />
    </div>
  );
}
