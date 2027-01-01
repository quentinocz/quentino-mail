import { getSetting } from './db';
import { decrypt } from './secure';
import { cekej, cekejPrubezne } from '../most';
export const ask = (model: string, system: string, user: string, maxTokens = 1024): Promise<string> => cekej('ai', model, system, user, maxTokens);

/**
 * Dlouhá odpověď, která se ukazuje, jak vzniká. Useknutou (strop délky)
 * nechá jednou dopsat — stejně jako Mac.
 */
export async function askLong(model: string, system: string, user: string,
  o: number | { maxTokens?: number; onChunk?: (text: string) => void } = {}): Promise<string> {
  const volby = typeof o === 'number' ? { maxTokens: o } : o;
  const strop = volby.maxTokens ?? 4000;
  const onChunk = (volby as any).onChunk as ((text: string) => void) | undefined;
  let text = '';
  const zpravy: any[] = [{ role: 'user', content: user }];
  for (let kolo = 0; kolo < 3; kolo++) {
    const pred = text;
    const r = await cekejPrubezne<{ text: string; stop: string }>('aiProud', kus => onChunk?.(pred + String(kus ?? '')), model, system, zpravy, strop);
    text = pred + r.text;
    if (r.stop !== 'max_tokens') break;
    zpravy.splice(1, zpravy.length, { role: 'assistant', content: text.trimEnd() }, { role: 'user', content: 'Pokračuj přesně od místa, kde jsi skončil. Nic neopakuj.' });
  }
  return text;
}

/** Dotaz s obrázky (popisky příspěvků) */
export const vytvor = (body: any): Promise<any> => cekej('aiVytvor', body);
export const recordUsage = () => {};

/** Kousek knihovny Anthropic, který potřebuje přehled modelů */
export const client = () => ({
  models: {
    async *list(_o?: unknown) {
      const klic = getSetting('anthropicApiKey', '');
      if (!klic) throw new Error('Chybí API klíč.');
      const r = await fetch('https://api.anthropic.com/v1/models?limit=100', { headers: { 'x-api-key': decrypt(klic), 'anthropic-version': '2023-06-01' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      yield* ((await r.json()) as any).data ?? [];
    }
  }
});

/** Zařazení jedné hlášky (shipphase.ts) — levný model jako na Macu */
export const classifyText = (system: string, user: string, _volby: string[]): Promise<string> =>
  ask(getSetting('fastModel', '') || 'claude-haiku-4-5-20251001', system, user, 256);
