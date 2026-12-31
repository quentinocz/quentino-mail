import { cekej } from '../most';
export const ask = (model: string, system: string, user: string, maxTokens = 1024): Promise<string> => cekej('ai', model, system, user, maxTokens);
export const askLong = ask;
export const recordUsage = () => {};
