/**
 * Tenký klient nad Supabase REST. Žádná knihovna — jsou to čtyři druhy dotazů
 * a `fetch` na ně stačí.
 */
import { supabaseFetch } from '../uloziste';
import { getSecrets } from './config';
import type { ChatConversation, ChatMessage } from '../../shared/types';

function base(): { url: string; key: string } {
  const s = getSecrets();
  if (!s.url || !s.anonKey) {
    throw new Error('Chat není nastavený (Chat → Nastavení: adresa Supabase a anon klíč).');
  }
  return { url: s.url, key: s.anonKey };
}

async function rest(path: string, init: RequestInit = {}): Promise<any> {
  const { url, key } = base();
  const res = await supabaseFetch(`${url}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      ...(init.method && init.method !== 'GET' ? { Prefer: 'return=representation' } : {}),
      ...(init.headers as Record<string, string> | undefined)
    }
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Chat: ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

function toConversation(r: any): ChatConversation {
  return {
    id: r.id,
    sessionId: r.session_id,
    status: r.status,
    name: r.customer_name ?? null,
    email: r.customer_email ?? null,
    phone: r.customer_phone ?? null,
    locale: r.customer_locale ?? 'cs',
    lastMessageAt: r.last_message_at,
    unread: r.unread_operator ?? 0,
    channel: r.channel ?? 'widget',
    createdAt: r.created_at,
    leftAt: r.left_at ?? null,
    answered: false
  };
}

function toMessage(r: any): ChatMessage {
  return {
    id: r.id,
    conversationId: r.conversation_id,
    sender: r.sender,
    content: r.content,
    contentType: r.content_type ?? null,
    createdAt: r.created_at,
    readAt: r.read_at ?? null
  };
}

/**
 * Nepřečtené podle skutečnosti, ne podle počítadla.
 *
 * `unread_operator` zvyšuje server u každé zprávy zákazníka, ale nuluje ho jen
 * ten, kdo konverzaci otevře ve webovém adminu — po odpovědi z Telegramu nebo
 * z jiného zařízení zůstane viset. Poslední zpráva je spolehlivější znamení:
 * je-li od nás, je vyřízeno.
 */
function effectiveUnread(row: any, lastSender: string | undefined): number {
  if (lastSender && lastSender !== 'customer') return 0;
  const counter = row.unread_operator ?? 0;
  // Poslední zpráva je od zákazníka, ale počítadlo je nulové (odpovědělo se
  // odjinud a pak přišla další otázka) — pořád je to jedna nepřečtená.
  return counter > 0 ? counter : (lastSender === 'customer' ? 1 : 0);
}

/*
 * Šetrné načítání (24. 12.: projekt hlásil „Database Unhealthy" a chat byl
 * s ~10 dotazy za minutu tím nejčastějším, co na databázi sahá).
 *
 * Seznam konverzací chtěl u každé její poslední zprávu — vnořený dotaz přes
 * celou tabulku zpráv, a to dvakrát za kolo (odznak i čekající zákazníci).
 * Teď si aplikace pamatuje, kdo v které konverzaci psal naposledy, a ptá se
 * jen na zprávy novější než ta poslední, kterou zná. Celý vnořený dotaz jde
 * jen napoprvé, po deseti minutách a když se objeví neznámá konverzace.
 * Dvě volání v jednom kole (do tří vteřin) dostanou tutéž odpověď.
 */
const POSLEDNI_ODESILATEL = new Map<string, string | undefined>();
let nejnovejsiZprava: { id: string; at: string } | null = null;
let celySeznamKdy = 0;
const CELY_SEZNAM_PO_MS = 10 * 60_000;
const SPOLECNA_ODPOVED_MS = 3_000;
const rozjete = new Map<boolean, { kdy: number; p: Promise<ChatConversation[]> }>();

/** Po vlastní změně (odpověď, přečteno, zavřeno) se seznam načte znovu */
export function zapomenSeznam(): void { rozjete.clear(); }

/** Zkoušky: začít od nuly */
export function __resetChatu(): void {
  POSLEDNI_ODESILATEL.clear(); nejnovejsiZprava = null; celySeznamKdy = 0; rozjete.clear(); ZPRAVY.clear();
}

export function listConversations(onlyOpen: boolean): Promise<ChatConversation[]> {
  const bezi = rozjete.get(onlyOpen);
  if (bezi && Date.now() - bezi.kdy < SPOLECNA_ODPOVED_MS) return bezi.p;
  const p = nactiSeznam(onlyOpen);
  rozjete.set(onlyOpen, { kdy: Date.now(), p });
  p.catch(() => { if (rozjete.get(onlyOpen)?.p === p) rozjete.delete(onlyOpen); });
  return p;
}

function oznacNejnovejsi(z: { id: string; created_at: string } | undefined) {
  if (z?.id && z.created_at && (!nejnovejsiZprava || z.created_at >= nejnovejsiZprava.at)) {
    nejnovejsiZprava = { id: z.id, at: z.created_at };
  }
}

async function nactiSeznam(onlyOpen: boolean): Promise<ChatConversation[]> {
  const filter = onlyOpen ? '&status=eq.open' : '';
  let rows: any[] | null = null;

  if (nejnovejsiZprava && Date.now() - celySeznamKdy < CELY_SEZNAM_PO_MS) {
    // Jen zprávy od poslední známé (včetně ní — stejný čas mají i dvě různé)
    const nove: any[] = (await rest(
      `messages?select=id,conversation_id,sender,created_at&created_at=gte.${encodeURIComponent(nejnovejsiZprava.at)}`
      + '&order=created_at.asc&limit=300'
    )) ?? [];
    if (nove.length < 300) {
      for (const z of nove) { POSLEDNI_ODESILATEL.set(z.conversation_id, z.sender); oznacNejnovejsi(z); }
      rows = (await rest(`conversations?select=*&order=last_message_at.desc&limit=150${filter}`)) ?? [];
      // Konverzace, o které nic nevíme (třeba zavřená mimo dřívější výběr) → celý dotaz
      if (rows!.some(r => !POSLEDNI_ODESILATEL.has(r.id))) rows = null;
    }
  }

  if (!rows) {
    // Značka nejnovější zprávy napřed — co přibude mezi tím, dožene příští kolo
    const top: any[] = (await rest('messages?select=id,created_at&order=created_at.desc&limit=1')) ?? [];
    // Poslední zpráva každé konverzace přijde rovnou s ní — vnořený výběr
    // s vlastním řazením a limitem.
    rows = (await rest(
      'conversations?select=*,messages(sender,created_at)'
      + '&messages.order=created_at.desc&messages.limit=1'
      + `&order=last_message_at.desc&limit=150${filter}`
    )) ?? [];
    for (const r of rows!) POSLEDNI_ODESILATEL.set(r.id, r.messages?.[0]?.sender);
    oznacNejnovejsi(top[0]);
    if (!nejnovejsiZprava) nejnovejsiZprava = { id: '', at: '1970-01-01T00:00:00Z' };
    celySeznamKdy = Date.now();
  }

  const list: ChatConversation[] = [];
  for (const r of rows!) {
    const last = POSLEDNI_ODESILATEL.get(r.id);
    const unread = effectiveUnread(r, last);
    // Zapomenuté počítadlo rovnou srovnáme, ať se webový admin i Telegram
    // dívají na totéž
    if ((r.unread_operator ?? 0) > 0 && unread === 0) {
      patchConversation(r.id, { unread_operator: 0 }).catch(() => {});
    }
    list.push({ ...toConversation(r), unread, answered: !!last && last !== 'customer' });
  }
  return list;
}

/** Součet nepřečtených u otevřených konverzací — pro odznak v přepínači. */
export async function unreadTotal(): Promise<{ unread: number; conversations: number }> {
  const list = await listConversations(true);
  return {
    unread: list.reduce((sum, c) => sum + c.unread, 0),
    conversations: list.filter(c => c.unread > 0).length
  };
}

/*
 * Zprávy otevřené konverzace: obrazovka chatu se ptá každé čtyři vteřiny.
 * Celá historie (až 500 zpráv) jde napoprvé a pak jednou za dvě minuty,
 * mezi tím jen zprávy od poslední známé.
 */
const ZPRAVY = new Map<string, { kdy: number; rows: any[] }>();
const CELE_ZPRAVY_PO_MS = 2 * 60_000;

export async function listMessages(conversationId: string): Promise<ChatMessage[]> {
  const id = encodeURIComponent(conversationId);
  const mam = ZPRAVY.get(conversationId);
  const posledni = mam?.rows[mam.rows.length - 1];
  if (mam && posledni?.created_at && Date.now() - mam.kdy < CELE_ZPRAVY_PO_MS) {
    const nove: any[] = (await rest(
      `messages?select=*&conversation_id=eq.${id}&created_at=gte.${encodeURIComponent(posledni.created_at)}&order=created_at.asc&limit=200`
    )) ?? [];
    if (nove.length < 200) {
      const zname = new Set(mam.rows.map(r => r.id));
      for (const r of nove) if (!zname.has(r.id)) mam.rows.push(r);
      return mam.rows.map(toMessage);
    }
  }
  const rows: any[] = (await rest(
    `messages?select=*&conversation_id=eq.${id}&order=created_at.asc&limit=500`
  )) ?? [];
  ZPRAVY.set(conversationId, { kdy: Date.now(), rows });
  if (ZPRAVY.size > 30) ZPRAVY.delete(ZPRAVY.keys().next().value!);
  return rows.map(toMessage);
}

export async function insertMessage(
  conversationId: string,
  content: string,
  contentType?: string
): Promise<ChatMessage> {
  const rows = await rest('messages', {
    method: 'POST',
    body: JSON.stringify({
      conversation_id: conversationId,
      content,
      sender: 'operator',
      ...(contentType ? { content_type: contentType } : {})
    })
  });
  await patchConversation(conversationId, { last_message_at: new Date().toISOString() });
  return toMessage(Array.isArray(rows) ? rows[0] : rows);
}

export async function patchConversation(id: string, patch: Record<string, unknown>): Promise<void> {
  zapomenSeznam();
  await rest(`conversations?id=eq.${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(patch)
  });
}

export async function markRead(id: string): Promise<void> {
  await patchConversation(id, { unread_operator: 0 });
}

export async function setStatus(id: string, status: 'open' | 'closed'): Promise<void> {
  await patchConversation(id, { status });
}

/** Ověření nastavení — dotaz, který nic nemění. */
export async function test(): Promise<string> {
  const rows = await rest('conversations?select=id&limit=1');
  return `Spojení funguje, konverzace se čtou (${(rows ?? []).length ? 'nějaké tam jsou' : 'zatím žádné'}).`;
}

/**
 * Oťukání projektu, aby ho Supabase neuspal.
 *
 * Bezplatný tarif projekt po několika dnech bez jediného dotazu uspí. Probrat
 * ho jde jen ručně v administraci a do té doby chat na webu nefunguje —
 * zákazník napíše a nikam to nedojde.
 *
 * Stačí libovolný dotaz, takže se posílá ten nejlacinější: jedno `id`
 * z konverzací. Vrací se čas, kdy se to povedlo, aby šlo v nastavení ukázat,
 * jak dlouho je projekt bez ozvání.
 *
 * Pozor na hranice toho, co tohle umí: aplikace udrží projekt vzhůru jen
 * tehdy, když sama běží. Když se týden nespustí, uspání to nezabrání —
 * proto se v nastavení zároveň píše, kdy naposledy prošlo.
 */
export async function keepAlive(): Promise<void> {
  await rest('conversations?select=id&limit=1');
}
