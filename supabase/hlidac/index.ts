/**
 * Hlídač — hlídá poštu a chat, i když je počítač vypnutý.
 *
 * Každou minutu ho budí plánovač v databázi. Podívá se do schránek, na nové
 * zprávy v chatu a na telefon pošle upozornění: přímo do aplikace (push od
 * Applu), a dokud ten není, přes ntfy. Mac mu své nálezy jen hlásí, takže se
 * o téže zprávě nikdy nepípne dvakrát.
 *
 * Tenhle soubor se neupravuje v administraci Supabase — sestavuje ho
 * `node scripts/hlidac-bundle.mjs` ze složky `supabase/hlidac`.
 */
import { ChybaPrihlaseni, Imap } from './imap.ts';
import { adresa, hlavicka, hlavicky, telo } from './mime.ts';
import { apnsNastaveni, cti, db, KLIC, odemkni, odesli, odvozeny, oznam, podepis, stejne, uloz, VYCHOZI, zamkni, type Obecne, type Zprava } from './sluzby.ts';
import { parseOrderEmail } from '../../src/main/orderparse.ts';
import { castkaZPredmetu, cisloNoveObjednavky, objednavkaHlaska } from '../../src/main/novaObjednavka.ts';

export const VERZE = 2;

const obecne = async (): Promise<Obecne> => ({ ...VYCHOZI, ...(await cti('obecne', {})) });

/* ---------- pošta ---------- */

/** Stejné pravidlo jako `shopMatchesSender` na počítači. */
export function zEshopu(email: string, domeny: string[]): boolean {
  const host = (email.split('@')[1] ?? '').toLowerCase().replace(/^www\./, '');
  if (!host) return false;
  const jmeno = (h: string) => h.split('.').slice(-2)[0] ?? '';
  return domeny.some(d => host === d || (jmeno(d).length >= 4 && jmeno(host).includes(jmeno(d))));
}

// deno-lint-ignore no-explicit-any
async function schranka(u: any, n: Obecne): Promise<void> {
  const ted = Date.now();
  /*
   * Po chybách se zpomaluje. Odmítnuté přihlášení opakované každou minutu by
   * u poskytovatele skončilo zablokováním schránky.
   */
  const pauza = u.prihlaseni_odmitnuto ? 30 : u.chyb >= 5 ? 5 : 0;
  if (pauza && ted - Date.parse(u.kontrola ?? 0) < pauza * 60_000) return;

  // Dvě kontroly téže schránky naráz by se zdržovaly navzájem
  const e = `hlidac_ucty?email=eq.${encodeURIComponent(u.email)}`;
  if (!(await db('POST', 'rpc/hlidac_zamkni', { ktery: u.email }))) return;

  // deno-lint-ignore no-explicit-any
  const zmena: any = { bezi_do: null, kontrola: new Date().toISOString() };
  let imap: Imap | null = null;
  try {
    const cfg = await odemkni(u.sifra);
    ({ imap } = await Imap.pripoj(cfg.host, cfg.port, cfg.tls));
    await imap.prihlas(cfg.user, cfg.heslo);
    const { uidValidity, uidNext } = await imap.otevri();
    let konec = Math.max(0, uidNext - 1);
    if (!u.uid_validity || Number(u.uid_validity) !== uidValidity) {
      // Poprvé (nebo po přestavbě schránky) se jen zapíše, odkud hlídat
      if (!uidNext) konec = Math.max(0, ...(await imap.noveUid(0)));
      Object.assign(zmena, { uid_validity: uidValidity, posledni_uid: konec });
    } else {
      const od = Number(u.posledni_uid);
      const nove = await imap.noveUid(od);
      const { udalosti } = await zeZprav(imap, nove.slice(-25), n);
      const r = await oznam(udalosti, n);
      // Co se nepovedlo ohlásit, zkusí se za minutu znovu
      if (r.vse) zmena.posledni_uid = Math.max(od, konec, ...nove);
    }
    Object.assign(zmena, { chyba: '', chyb: 0, prihlaseni_odmitnuto: false });
  } catch (err) {
    zmena.chyba = (err as Error).message.slice(0, 300);
    zmena.chyb = (u.chyb ?? 0) + 1;
    zmena.prihlaseni_odmitnuto = err instanceof ChybaPrihlaseni;
    // Ticho je u hlídače nejhorší porucha — jednou se řekne, že nevidí
    if (zmena.chyb === (zmena.prihlaseni_odmitnuto ? 2 : 10)) {
      await odesli({
        druh: 'system', titulek: 'Hlídač nevidí do schránky',
        text: `${u.email}: ${zmena.chyba}\nUpozornění na poštu teď chodí jen ze zapnutého Macu.`, odkaz: 'quentino-mail://mail'
      }, n).catch(() => {});
    }
  } finally {
    imap?.zavri();
    await db('PATCH', e, zmena, 'return=minimal');
  }
}

async function zeZprav(imap: Imap, uid: number[], n: Obecne): Promise<{ udalosti: Zprava[] }> {
  const udalosti: Zprava[] = [];
  if (!uid.length) return { udalosti };
  const hl = await imap.hlavicky(uid);
  for (const u of uid) {
    const syrove = hl.get(u);
    if (!syrove) continue;
    const h = hlavicky(syrove);
    // Stará zpráva přesunutá zpátky do doručené pošty není novinka
    const kdy = Date.parse(h.date ?? '');
    if (Number.isFinite(kdy) && Date.now() - kdy > 3 * 86_400_000) continue;
    const od = adresa(h.from ?? '');
    const predmet = hlavicka(h.subject ?? '');
    const mid = (h['message-id'] ?? '').replace(/[<>\s]/g, '');
    const odkaz = mid ? `quentino-mail://mail?mid=${encodeURIComponent(mid)}` : 'quentino-mail://mail';
    const cislo = zEshopu(od.email, n.domeny) ? cisloNoveObjednavky(predmet) : null;
    const klic = cislo ? `obj:${cislo}` : `mail:${mid || `${od.email}|${h.date}|${predmet}`}`;

    if (cislo && n.objednavky) {
      let karta = null;
      try {
        const b = await imap.telo(u);
        if (b) karta = parseOrderEmail({ subject: predmet, ...telo(b), toAddr: adresa(h.to ?? '').email });
      } catch { /* ohlásí se aspoň číslo a částka z předmětu */ }
      const { title, message } = objednavkaHlaska(cislo, karta, castkaZPredmetu(predmet));
      udalosti.push({ druh: 'order', titulek: title, text: message, odkaz, klic, cislo });
    } else if (n.posta) {
      udalosti.push({ druh: 'mail', titulek: od.jmeno || od.email || 'Neznámý odesílatel', text: predmet || '(bez předmětu)', odkaz, klic });
    }
  }
  return { udalosti };
}

/* ---------- chat ---------- */

interface ChatZprava { id: string; conversation_id: string; content: string | null }

async function chat(zpravy: ChatZprava[], n: Obecne): Promise<void> {
  const udalosti: Zprava[] = [];
  for (const z of zpravy) {
    const k = (await db('GET', `conversations?id=eq.${encodeURIComponent(z.conversation_id)}&select=customer_name,customer_email`))[0] ?? {};
    udalosti.push({
      druh: 'chat', titulek: k.customer_name || k.customer_email || 'Zákazník',
      text: (z.content || 'Nová zpráva v chatu').slice(0, 200),
      odkaz: `quentino-mail://chat?id=${encodeURIComponent(z.conversation_id)}`, klic: `chat:${z.id}`
    });
  }
  if (udalosti.length) await oznam(udalosti, n);
}

/** Pojistka: co spoušť v databázi nestihla předat, dohledá pravidelná kontrola. */
async function zmeskanyChat(n: Obecne): Promise<void> {
  if (!n.chat || !n.chatOd) return;
  const od = new Date(Math.max(Date.now() - 15 * 60_000, Date.parse(n.chatOd))).toISOString();
  const nove: ChatZprava[] = await db('GET', `messages?sender=eq.customer&created_at=gte.${encodeURIComponent(od)}&select=id,conversation_id,content&order=created_at.asc&limit=30`);
  if (!nove.length) return;
  const klice = nove.map(z => `"chat:${z.id}"`).join(',');
  const zname = new Set((await db('GET', `hlidac_odeslano?hotovo=eq.true&klic=in.(${encodeURIComponent(klice)})&select=klic`)).map(r => r.klic));
  await chat(nove.filter(z => !zname.has(`chat:${z.id}`)), n);
}

/* ---------- požadavky ---------- */

async function kontrola(): Promise<unknown> {
  const n = await obecne();
  const ucty = await db('GET', 'hlidac_ucty?select=*');
  await Promise.all([
    ...ucty.map(u => schranka(u, n).catch(e => console.error(u.email, (e as Error).message))),
    zmeskanyChat(n).catch(e => console.error('chat', (e as Error).message))
  ]);
  await uloz('beh', { kdy: new Date().toISOString() });
  if (new Date().getMinutes() === 0) {
    await db('DELETE', `hlidac_odeslano?kdy=lt.${new Date(Date.now() - 30 * 86_400_000).toISOString()}`, undefined, 'return=minimal');
  }
  return { ok: true, schranek: ucty.length };
}

async function stav(): Promise<unknown> {
  const [beh, push, ucty, zarizeni, a, n] = await Promise.all([
    cti('beh', { kdy: '' }), cti('push_stav', {}),
    db('GET', 'hlidac_ucty?select=email,kontrola,chyba,uid_validity&order=email'),
    db('GET', 'hlidac_zarizeni?select=nazev,videno,prostredi&order=videno.desc'), apnsNastaveni().catch(() => null), obecne()
  ]);
  return {
    ok: true, verze: VERZE, beh: beh.kdy, push,
    ucty: ucty.map(u => ({ email: u.email, kontrola: u.kontrola, chyba: u.chyba, hlida: !!u.uid_validity })),
    telefony: zarizeni, apns: a ? { keyId: a.keyId, teamId: a.teamId } : null, ntfy: n.ntfy && !!n.ntfyTopic
  };
}

// deno-lint-ignore no-explicit-any
async function proved(p: any, kdo: 'pan' | 'telefon' | 'cron'): Promise<unknown> {
  const smi: Record<string, string[]> = {
    pan: ['stav', 'ucty', 'obecne', 'apns', 'zkouska', 'kontrola', 'ohlas', 'test'], telefon: ['stav', 'zarizeni', 'odhlas', 'test'], cron: ['kontrola', 'chat']
  };
  if (!smi[kdo].includes(p.akce)) throw new Error('Tohle s tímhle klíčem nejde');
  switch (p.akce) {
    case 'stav': return await stav();
    case 'kontrola': return await kontrola();
    case 'chat': {
      const n = await obecne();
      if (n.chat) await chat([{ id: String(p.id), conversation_id: String(p.konverzace), content: p.text ?? null }], n);
      return { ok: true };
    }
    case 'ohlas': {
      const r = await oznam((p.udalosti ?? []) as Zprava[], await obecne());
      return { ok: !r.chyba, ...r };
    }
    case 'test': {
      const r = await odesli({ druh: 'system', titulek: 'Quentino', text: 'Zkušební upozornění. Když tohle vidíš na telefonu, je hotovo.' }, await obecne());
      return { ...r, ok: r.push > 0 || r.ntfy };
    }
    case 'zarizeni':
      if (!/^[0-9a-f]{32,200}$/i.test(p.token ?? '')) throw new Error('Neplatné číslo zařízení');
      await db('POST', 'hlidac_zarizeni', {
        token: p.token.toLowerCase(), prostredi: p.prostredi === 'zkusebni' ? 'zkusebni' : 'ostre',
        nazev: String(p.nazev ?? '').slice(0, 80), videno: new Date().toISOString()
      }, 'resolution=merge-duplicates,return=minimal');
      return { ok: true, apns: !!(await apnsNastaveni().catch(() => null)) };
    case 'odhlas':
      await db('DELETE', `hlidac_zarizeni?token=eq.${encodeURIComponent(String(p.token ?? '').toLowerCase())}`, undefined, 'return=minimal');
      return { ok: true };
    case 'obecne': {
      const stare = await obecne();
      await uloz('obecne', { ...stare, ...p.hodnoty, chatOd: stare.chatOd || new Date().toISOString() });
      return { ok: true };
    }
    case 'apns': {
      const a = { p8: String(p.p8 ?? ''), keyId: String(p.keyId ?? '').trim(), teamId: String(p.teamId ?? '').trim(), bundleId: String(p.bundleId ?? '').trim() };
      // Nečitelný klíč se pozná hned, ne až s první objednávkou
      await podepis(a, Math.floor(Date.now() / 1000)).catch(() => { throw new Error('Soubor s klíčem se nedá přečíst — je to ten .p8 od Applu?'); });
      await uloz('apns', { sifra: await zamkni(a) });
      await uloz('apns_prukaz', { sifra: '' });
      return { ok: true };
    }
    case 'zkouska': {
      const { imap, pozdrav } = await Imap.pripoj(String(p.host), Number(p.port), !!p.tls, 20_000);
      imap.zavri();
      return { ok: true, pozdrav: pozdrav.slice(0, 160) };
    }
    case 'ucty': {
      const chci = (p.ucty ?? []) as { email: string; host: string; port: number; tls: boolean; user: string; heslo: string }[];
      const mam = await db('GET', 'hlidac_ucty?select=email,sifra');
      for (const { email, ...cfg } of chci) {
        const stary = mam.find(m => m.email === email);
        const puvodni = stary ? await odemkni(stary.sifra).catch(() => null) : null;
        if (puvodni && JSON.stringify(puvodni) === JSON.stringify(cfg)) continue;
        const jinam = !puvodni || puvodni.host !== cfg.host || puvodni.user !== cfg.user;
        await db('POST', 'hlidac_ucty', {
          email, sifra: await zamkni(cfg), chyba: '', chyb: 0, prihlaseni_odmitnuto: false, bezi_do: null, ...(jinam ? { uid_validity: null, posledni_uid: 0 } : {})
        }, 'resolution=merge-duplicates,return=minimal');
      }
      for (const m of mam) if (!chci.some(c => c.email === m.email)) await db('DELETE', `hlidac_ucty?email=eq.${encodeURIComponent(m.email)}`, undefined, 'return=minimal');
      return await kontrola();
    }
  }
}

const odpovez = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });

export async function obsluz(req: Request): Promise<Response> {
  if (req.method !== 'POST') return odpovez({ ok: false, error: 'Hlídač běží, ale takhle se s ním nemluví.' }, 405);
  if (KLIC().length < 32) return odpovez({ ok: false, error: 'Chybí tajemství HLIDAC_KLIC (Edge Functions → Secrets).' }, 503);
  const k = req.headers.get('x-hlidac') ?? '';
  const kdo = stejne(k, KLIC()) ? 'pan' : stejne(k, await odvozeny('telefon')) ? 'telefon' : stejne(k, await odvozeny('cron')) ? 'cron' : null;
  if (!kdo) return odpovez({ ok: false, error: 'Klíč hlídače nesouhlasí.' }, 401);
  try {
    return odpovez(await proved(await req.json(), kdo));
  } catch (e) {
    return odpovez({ ok: false, error: (e as Error).message }, 400);
  }
}

Deno.serve(obsluz);
