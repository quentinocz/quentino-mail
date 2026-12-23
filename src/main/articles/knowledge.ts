import fs from 'fs';
import path from 'path';
import { getDb } from '../db';
import { rozbal } from '../zip';

/**
 * Znalosti pro psaní článků.
 *
 * Patrik (23. 12.): „přidej možnost globálně k článkům dodávat soubory
 * znalostí — příručky o stylu, o společenském oblečení, co se k sobě
 * hodí, i jiné už napsané články… ale pozor, aby AI necpala do článku
 * uměle tyto znalosti, když k tomu nebude důvod. Chci jen, aby si
 * nevymýšlela, co se k sobě hodí, podle nějakých fabulovaných pravidel."
 *
 * Proto:
 *  - do zadání jde jen to, co se týká tématu (`vyberZnalosti`): malé
 *    znalosti celé, velké po úryvcích seřazených podle shody se zadáním;
 *  - pokyn říká, že znalosti jsou **zdroj pravidel**, ne obsah, který se
 *    má do článku dostat — co se nehodí, se vynechá, a co v nich není, se
 *    nevymýšlí.
 *
 * PDF čte okno aplikace (pdf.js je jen tam) a posílá sem hotový text.
 */

export type KnowledgeKind = 'soubor' | 'text' | 'clanek';

export interface KnowledgeRow {
  id: number;
  kind: KnowledgeKind;
  title: string;
  fileName: string;
  articleId: number | null;
  enabled: boolean;
  chars: number;
  preview: string;
  createdAt: string;
  updatedAt: string;
}

/** Strop jednoho zdroje — víc už je spíš kniha než příručka a do zadání by se stejně nevešla. */
const MAX_CHARS = 400_000;

/* ---------- převod na text ---------- */

function entity(text: string): string {
  return text
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}

/** Čistý text z HTML: nadpisy a odstavce na samostatných řádcích, odrážky s pomlčkou. */
export function htmlNaText(html: string): string {
  return entity(String(html ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<h([1-6])[^>]*>/gi, '\n\n## ')
    .replace(/<\/h[1-6]>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|ul|ol|table|figure|blockquote|section)>/gi, '\n\n')
    .replace(/<\/tr>/gi, '\n')
    .replace(/<\/li>/gi, '')
    .replace(/<t[dh][^>]*>/gi, ' | ')
    .replace(/<[^>]+>/g, ''))
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Text z dokumentu Wordu (.docx). Je to ZIP a text je ve `word/document.xml`:
 * odstavec `<w:p>`, kousky textu `<w:t>`, tabulátor a zalomení zvlášť.
 * Nadpisy (styl Heading/Nadpis) dostanou `##`, ať je v úryvcích vidět,
 * k čemu patří.
 */
export function docxNaText(data: Buffer): string {
  const polozky = rozbal(data);
  const doc = polozky.find(one => one.jmeno === 'word/document.xml');
  if (!doc) throw new Error('V souboru není text dokumentu Wordu (word/document.xml).');
  const xml = doc.data.toString('utf8');
  const odstavce: string[] = [];
  for (const kus of xml.split(/<w:p[ >]/).slice(1)) {
    const p = kus.split('</w:p>')[0];
    const nadpis = /<w:pStyle w:val="(Heading|Nadpis|Title)[^"]*"/i.test(p);
    const seznam = /<w:numPr>/.test(p);
    let raw = '';
    const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br[^>]*\/>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(p))) {
      if (m[1] !== undefined) raw += m[1];
      else raw += m[0].startsWith('<w:tab') ? '\t' : '\n';
    }
    const text = entity(raw).trim();
    if (!text) continue;
    odstavce.push(nadpis ? `## ${text}` : seznam ? `- ${text}` : text);
  }
  return odstavce.join('\n\n').trim();
}

/** Text z RTF — jen základ: řídicí slova pryč, \par jako konec odstavce. */
function rtfNaText(rtf: string): string {
  return rtf
    .replace(/\\par[d]?/g, '\n')
    .replace(/\\'([0-9a-f]{2})/gi, (_m, h) => Buffer.from([parseInt(h, 16)]).toString('latin1'))
    .replace(/\\u(-?\d+)\??/g, (_m, n) => String.fromCharCode((Number(n) + 65536) % 65536))
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Přípony, které umí přečíst hlavní proces. PDF čte okno aplikace. */
export const KNOWLEDGE_EXTS = ['.txt', '.md', '.markdown', '.html', '.htm', '.docx', '.rtf', '.csv'];

export function textZeSouboru(file: string): string {
  const ext = path.extname(file).toLowerCase();
  const data = fs.readFileSync(file);
  if (ext === '.docx') return docxNaText(data);
  const raw = data.toString('utf8').replace(/^\uFEFF/, '');
  if (ext === '.html' || ext === '.htm') return htmlNaText(raw);
  if (ext === '.rtf') return rtfNaText(raw);
  if (KNOWLEDGE_EXTS.includes(ext)) return raw.trim();
  throw new Error(`Soubor ${path.basename(file)} neumím přečíst — jde PDF, Word (.docx), text, Markdown nebo HTML.`);
}

/* ---------- úložiště ---------- */

function parse(row: any, content?: string): KnowledgeRow {
  const text = content ?? String(row.content ?? '');
  return {
    id: row.id,
    kind: row.kind === 'soubor' || row.kind === 'clanek' ? row.kind : 'text',
    title: row.title ?? '',
    fileName: row.file_name ?? '',
    articleId: row.article_id ?? null,
    enabled: row.enabled !== 0,
    chars: text.length,
    preview: text.replace(/\s+/g, ' ').slice(0, 220),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/** Čerstvý text hotového článku: název a tělo ve zdrojovém jazyce. */
function textClanku(articleId: number): { title: string; text: string } | null {
  const d = getDb();
  const art = d.prepare('SELECT source_lang FROM art_articles WHERE id = ?').get(articleId) as any;
  if (!art) return null;
  const v = (d.prepare('SELECT title, long FROM art_langs WHERE article_id = ? AND lang = ? AND long != \'\'')
    .get(articleId, art.source_lang)
    ?? d.prepare('SELECT title, long FROM art_langs WHERE article_id = ? AND long != \'\' ORDER BY lang').get(articleId)) as any;
  if (!v) return null;
  return { title: v.title ?? '', text: htmlNaText(v.long ?? '') };
}

function obsah(row: any): string {
  if (row.kind === 'clanek' && row.article_id) {
    const art = textClanku(row.article_id);
    if (art?.text) return `${art.title ? `## ${art.title}\n\n` : ''}${art.text}`;
  }
  return String(row.content ?? '');
}

export function listKnowledge(): KnowledgeRow[] {
  const rows = getDb().prepare('SELECT * FROM art_knowledge ORDER BY created_at DESC, id DESC').all() as any[];
  return rows.map(row => parse(row, obsah(row)));
}

export function knowledgeText(id: number): string {
  const row = getDb().prepare('SELECT * FROM art_knowledge WHERE id = ?').get(id) as any;
  if (!row) throw new Error('Zdroj znalostí už neexistuje.');
  return obsah(row);
}

export function addKnowledgeText(input: { title: string; content: string; kind?: KnowledgeKind; fileName?: string }): KnowledgeRow {
  const content = String(input.content ?? '').trim();
  if (!content) throw new Error('Zdroj nemá žádný text.');
  if (content.length > MAX_CHARS) {
    throw new Error(`Text má ${content.length.toLocaleString('cs-CZ')} znaků — víc než ${MAX_CHARS.toLocaleString('cs-CZ')}. Rozděl ho na menší části.`);
  }
  const now = new Date().toISOString();
  const title = String(input.title ?? '').trim() || content.split('\n')[0].replace(/^#+\s*/, '').slice(0, 80) || 'Znalosti';
  const info = getDb().prepare(
    `INSERT INTO art_knowledge (kind, title, file_name, content, enabled, created_at, updated_at)
     VALUES (?, ?, ?, ?, 1, ?, ?)`
  ).run(input.kind === 'soubor' ? 'soubor' : 'text', title, input.fileName ?? '', content, now, now);
  return parse(getDb().prepare('SELECT * FROM art_knowledge WHERE id = ?').get(info.lastInsertRowid));
}

export function addKnowledgeArticle(articleId: number): KnowledgeRow {
  const d = getDb();
  const existing = d.prepare('SELECT * FROM art_knowledge WHERE kind = \'clanek\' AND article_id = ?').get(articleId) as any;
  if (existing) return parse(existing, obsah(existing));
  const art = textClanku(articleId);
  if (!art?.text) throw new Error('Článek zatím nemá text — do znalostí se dá přidat až napsaný.');
  const now = new Date().toISOString();
  const info = d.prepare(
    `INSERT INTO art_knowledge (kind, title, file_name, article_id, content, enabled, created_at, updated_at)
     VALUES ('clanek', ?, '', ?, ?, 1, ?, ?)`
  ).run(art.title || `Článek ${articleId}`, articleId, art.text, now, now);
  const row = d.prepare('SELECT * FROM art_knowledge WHERE id = ?').get(info.lastInsertRowid);
  return parse(row, obsah(row));
}

/**
 * Soubory z počítače. Co umí hlavní proces, uloží rovnou; PDF vrátí oknu
 * jako data (pdf.js je jen tam) a to pošle zpátky hotový text.
 */
export function addKnowledgeFiles(files: string[]): {
  added: KnowledgeRow[];
  pdf: { name: string; data: string }[];
  errors: string[];
} {
  const added: KnowledgeRow[] = [];
  const pdf: { name: string; data: string }[] = [];
  const errors: string[] = [];
  for (const file of files) {
    const name = path.basename(file);
    try {
      if (path.extname(file).toLowerCase() === '.pdf') {
        pdf.push({ name, data: fs.readFileSync(file).toString('base64') });
        continue;
      }
      const text = textZeSouboru(file);
      if (!text) { errors.push(`${name}: v souboru není žádný text.`); continue; }
      added.push(addKnowledgeText({
        title: name.replace(/\.[^.]+$/, ''), content: text, kind: 'soubor', fileName: name
      }));
    } catch (e: any) {
      errors.push(`${name}: ${e.message}`);
    }
  }
  return { added, pdf, errors };
}

export function updateKnowledge(id: number, patch: { title?: string; enabled?: boolean; content?: string }): KnowledgeRow {
  const d = getDb();
  const row = d.prepare('SELECT * FROM art_knowledge WHERE id = ?').get(id) as any;
  if (!row) throw new Error('Zdroj znalostí už neexistuje.');
  const content = patch.content !== undefined && row.kind !== 'clanek' ? String(patch.content).trim() : row.content;
  if (!content && row.kind !== 'clanek') throw new Error('Zdroj nemůže být prázdný.');
  d.prepare('UPDATE art_knowledge SET title = ?, enabled = ?, content = ?, updated_at = ? WHERE id = ?').run(
    patch.title !== undefined ? String(patch.title).trim() || row.title : row.title,
    patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : row.enabled,
    content,
    new Date().toISOString(),
    id
  );
  const next = d.prepare('SELECT * FROM art_knowledge WHERE id = ?').get(id) as any;
  return parse(next, obsah(next));
}

export function removeKnowledge(id: number): void {
  getDb().prepare('DELETE FROM art_knowledge WHERE id = ?').run(id);
}

/* ---------- výběr do zadání ---------- */

/** Do zadání jde nejvýš tolik znaků znalostí (asi 7 tisíc tokenů) */
export const KNOWLEDGE_BUDGET = 24_000;
const KUS = 1_400;

/** Slova bez diakritiky, oříznutá na kmen — „motýlka" i „motýlek" je totéž. */
export function kmeny(text: string): string[] {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(w => w.length >= 3 && !STOP.has(w))
    .map(w => (w.length > 6 ? w.slice(0, 6) : w.length > 4 ? w.slice(0, w.length - 1) : w));
}

const STOP = new Set(['jak', 'pro', 'pri', 'nebo', 'ale', 'jako', 'kdyz', 'aby', 'ten', 'tak', 'jen', 'jsou',
  'byt', 'bude', 'ktery', 'ktera', 'ktere', 'take', 'tento', 'tato', 'toto', 'jeho', 'jeji', 'jejich',
  'the', 'and', 'for', 'with', 'you', 'your', 'are', 'this', 'that', 'clanek', 'clanku', 'quentino']);

/** Úryvky po odstavcích; každý nese nejbližší nadpis, ať je jasné, k čemu patří. */
export function rozdelNaKusy(text: string, max = KUS): { nadpis: string; text: string }[] {
  const out: { nadpis: string; text: string }[] = [];
  let nadpis = '';
  let buf = '';
  const flush = () => { if (buf.trim()) out.push({ nadpis, text: buf.trim() }); buf = ''; };
  for (const odst of String(text ?? '').split(/\n\s*\n/)) {
    let t = odst.trim();
    if (!t) continue;
    // Nadpis na prvním řádku odstavce (i bez prázdného řádku pod ním)
    const prvni = t.split('\n')[0];
    if (/^#{1,6}\s/.test(prvni) && prvni.length < 160) {
      flush();
      nadpis = prvni.replace(/^#+\s*/, '');
      t = t.slice(prvni.length).trim();
      if (!t) continue;
    }
    if (buf && buf.length + t.length > max) flush();
    // Odstavec delší než celý úryvek se rozdělí po větách
    if (t.length > max) {
      for (const veta of t.split(/(?<=[.!?])\s+/)) {
        if (buf && buf.length + veta.length > max) flush();
        buf += (buf ? ' ' : '') + veta;
      }
      continue;
    }
    buf += (buf ? '\n\n' : '') + t;
  }
  flush();
  return out;
}

/**
 * Co ze znalostí dát do zadání článku.
 *
 * Když se všechny vybrané zdroje vejdou do stropu, jdou celé — model pak
 * nemá důvod si nic domýšlet. Jinak se rozdělí na úryvky a vybere se to,
 * co se nejvíc shoduje se zadáním (téma, název, výrazy, produkty,
 * odkazy); úryvky bez jediné shody nejdou vůbec. Výsledek drží pořadí
 * úryvků ve zdroji, ať text dává smysl.
 */
export function vyberZnalosti(input: {
  dotaz: string;
  ids?: number[] | null;
  /** Článek, který se právě píše — sám sobě znalostí není */
  vynech?: number | null;
  budget?: number;
}): { zdroje: { id: number; title: string; text: string }[]; celkem: number; vybrano: number } {
  const budget = input.budget ?? KNOWLEDGE_BUDGET;
  const rows = (getDb().prepare('SELECT * FROM art_knowledge WHERE enabled = 1 ORDER BY id').all() as any[])
    .filter(row => !input.ids || input.ids.includes(row.id))
    .filter(row => !(row.kind === 'clanek' && input.vynech && row.article_id === input.vynech))
    .map(row => ({ id: row.id as number, title: String(row.title ?? ''), text: obsah(row) }))
    .filter(row => row.text.trim());
  const celkem = rows.reduce((n, r) => n + r.text.length, 0);
  if (rows.length === 0) return { zdroje: [], celkem: 0, vybrano: 0 };
  if (celkem <= budget) return { zdroje: rows, celkem, vybrano: celkem };

  const dotaz = new Set(kmeny(input.dotaz));
  const kusy = rows.flatMap(row => rozdelNaKusy(row.text).map((kus, poradi) => ({
    id: row.id, title: row.title, poradi, ...kus, slova: kmeny(`${kus.nadpis} ${kus.text}`)
  })));
  // Vzácné slovo váží víc než slovo, které je skoro všude (idf)
  const df = new Map<string, number>();
  for (const kus of kusy) for (const w of new Set(kus.slova)) df.set(w, (df.get(w) ?? 0) + 1);
  const skore = kusy.map(kus => {
    const tf = new Map<string, number>();
    for (const w of kus.slova) if (dotaz.has(w)) tf.set(w, (tf.get(w) ?? 0) + 1);
    let s = 0;
    for (const [w, n] of tf) s += Math.log(1 + kusy.length / (df.get(w) ?? 1)) * (1 + Math.log(n));
    // Shoda v nadpisu úryvku je silnější signál než zmínka v textu
    for (const w of kmeny(kus.nadpis)) if (dotaz.has(w)) s += 1.5;
    return { kus, s: s / Math.sqrt(1 + kus.slova.length / 120) };
  }).filter(one => one.s > 0).sort((a, b) => b.s - a.s);

  const vybrane: typeof kusy = [];
  let delka = 0;
  for (const { kus } of skore) {
    if (delka + kus.text.length > budget) continue;
    vybrane.push(kus);
    delka += kus.text.length;
  }
  const zdroje = rows.map(row => ({
    id: row.id,
    title: row.title,
    text: vybrane.filter(k => k.id === row.id).sort((a, b) => a.poradi - b.poradi)
      .map(k => (k.nadpis ? `## ${k.nadpis}\n${k.text}` : k.text)).join('\n\n[…]\n\n')
  })).filter(z => z.text);
  return { zdroje, celkem, vybrano: delka };
}

/**
 * Blok znalostí do zadání modelu.
 *
 * Pokyn je napsaný proti dvěma chybám: modelu, který si pravidla
 * kombinování vymýšlí, a modelu, který do článku nacpe všechno, co dostal.
 */
export function knowledgeBlock(input: Parameters<typeof vyberZnalosti>[0]): string {
  const { zdroje } = vyberZnalosti(input);
  if (zdroje.length === 0) return '';
  return [
    '',
    'ZNALOSTI QUENTINO — výňatky z našich příruček a hotových článků. Jsou to podklady, ne text k přepsání:',
    '- Pravidla o stylu, etiketě, příležitostech a o tom, co se k čemu hodí (barvy, vzory, látky, kombinace), ber odsud.',
    '- Co v nich není a není to obecně známé, si nevymýšlej. Napiš to obecněji, nebo to vynech. Nikdy nevydávej vlastní domněnku za pravidlo.',
    '- Použij jen to, co se k tématu článku opravdu hodí. Nic nevkládej jen proto, že to tu je; článek nemá být výtah ze znalostí.',
    '- Necituj je doslova a nepiš, že vycházíš z příruček. Piš vlastními slovy, hlasem článku.',
    '- Když si dva zdroje odporují, drž se konkrétnějšího a zbytečně to nerozváděj.',
    ...zdroje.map(z => `\n=== ${z.title} ===\n${z.text}`),
    '=== konec znalostí ==='
  ].join('\n');
}

export const __test = { htmlNaText, docxNaText, rozdelNaKusy, kmeny, vyberZnalosti, knowledgeBlock };
