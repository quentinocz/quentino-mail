import { getSetting } from './db';
import { decrypt } from './secure';
import { cekej } from '../most';
export const ask = (model: string, system: string, user: string, maxTokens = 1024): Promise<string> => cekej('ai', model, system, user, maxTokens);
export const askLong = ask;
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
